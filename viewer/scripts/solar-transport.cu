// Directional, porous slab response for a single feather or overlapped stack.
// All lengths in extinction mean free paths. Artistic coefficients shared
// with the original solver. No inference of species-specific optical constants.
//
// nvcc -O3 -arch=native scripts/solar-transport.cu -o /tmp/solar
// /tmp/solar 256 42 > /tmp/response.bin
// C++ cross-check: c++ -O3 -std=c++17 -x c++ scripts/solar-transport.cu -o /tmp/cpu
// /tmp/cpu 256 42 60737 > /tmp/cell.bin
//
// Layout in increasing stride: relative azimuth, optical depth, incident
// cosine, outgoing cosine. RGB = pi * emerging scattered radiance per unit
// beam irradiance, A = unscattered *flux*. Never blur the solar disc into RGB.
#include <cmath>
#include <cstdio>
#include <cstdlib>
#include <cstdint>
#include <chrono>
#include <vector>
#ifdef __CUDACC__
#include <cuda_runtime.h>
#define HD __host__ __device__
#define CUDA(e) do {auto code = (e); if(code!=cudaSuccess) {fprintf(stderr,"CUDA failed: %s\n",cudaGetErrorString(code)); return 1;}} while(0)
#else
#define HD
#endif
constexpr int AZ=20,DEPTH=36,MU=14,N=AZ*DEPTH*MU*MU;
constexpr int NT=256, BATCH=8;
constexpr float PI=3.14159265358979323846f;
struct Response {float r,g,b,d;};
struct Ray {float x,y,z;};
HD float unit(unsigned &seed) {
  seed=seed*747796405u+2891336453u;
  unsigned w=((seed>>((seed>>28)+4))^seed)*277803737u;
  return float(((w>>22)^w)>>9)*1.19209289551e-7f+5.96046447754e-8f;
}
HD float sine(float z){return sqrtf(fmaxf(0.f,1-z*z));}
HD float dot(Ray a,Ray b){return a.x*b.x+a.y*b.y+a.z*b.z;}
HD Ray rotate(Ray a,float cosine,float phi){
  // Coordinate frame with its third column in the actual travel direction.
  float k=copysignf(1.f,a.z),n=-1.f/(k+a.z),xy=a.x*a.y*n;
  float u=sine(cosine)*cosf(phi),v=sine(cosine)*sinf(phi);
  Ray b{
    (1+k*a.x*a.x*n)*u+xy*v+cosine*a.x,
    (k*xy)*u+(k+a.y*a.y*n)*v+cosine*a.y,
    -k*a.x*u-a.y*v+cosine*a.z
  };
  float t=1.f/sqrtf(dot(b,b));
  return {b.x*t,b.y*t,b.z*t};
}
HD Response add(Response a,Response b){return {a.r+b.r,a.g+b.g,a.b+b.b,a.d+b.d};}
struct Cell {Ray beam,eye;float depth;};
HD Cell cell(int bin){
  float az=PI*(bin%AZ)/(AZ-1);
  float u=float(bin/AZ%DEPTH)/(DEPTH-1);
  float ci=.045f+.955f*float(bin/(AZ*DEPTH)%MU)/(MU-1);
  float co=.045f+.955f*float(bin/(AZ*DEPTH*MU))/(MU-1);
  return {{sine(ci),0,ci},{sine(co)*cosf(az),sine(co)*sinf(az),co},14.f*u*u};
}
HD Response trace(Cell q,unsigned seed){
  // Random microcolumn thickness reduces unresolved extinction contrast.
  // Any macroscopic tears or open gaps are resolved separately in geometry.
  float t=q.depth*(.70f+.60f*unit(seed));
  float a=fmaxf(0.f,1.f-sqrtf(fmaxf(0.f,(q.depth-.42f)/4.45f)));
  if(unit(seed)<.086f*a*a)t*=.08f;
  // The zero-event term can be integrated exactly along a straight ray.
  Response L{0,0,0,expf(-t/q.beam.z)};
  float z=0.f,r=1.f,g=1.f,b=1.f;
  Ray d=q.beam;
  const float h=.56f;
  for(int bounce=0;bounce<54;bounce++){
    z-=d.z*logf(unit(seed));
    if(z>=t||z<0.f)break;
    r*=.77f;g*=.656f;b*=.50f;
    // Next-event estimation. A connection from every collision to the
    // outgoing ray avoids waiting for a random walk to enter a tiny cone.
    float k=1+h*h-2*h*dot(d,q.eye);
    float phase=(1-h*h)/(.0000001f+4*k*sqrtf(k)); // HG times pi
    float toward=phase*expf((z-t)/q.eye.z)*q.beam.z/q.eye.z;
    L.r+=r*toward;L.g+=g*toward;L.b+=b*toward;
    if(bounce>=8){
      if(unit(seed)>.83f)break;
      r/=.83f;g/=.83f;b/=.83f;
    }
    float v=(1-h*h)/(1-h+2*h*unit(seed));
    float ct=(1+h*h-v*v)/(2*h);
    d=rotate(d,ct,2*PI*unit(seed));
  }
  return L;
}
HD Response batch(int bin,int id,unsigned salt){
  Cell q=cell(bin);
  Response sum{};
  for(int i=0;i<BATCH;i++){
    unsigned seed=salt*0x1727d1b5u+(bin+73)*0x94d049bbu+(unsigned(id)*BATCH+i)*0x9e3779b9u;
    sum=add(sum,trace(q,seed));
  }
  return sum;
}
#ifdef __CUDACC__
__global__ void integrate(Response *sums,int begin,int group,unsigned salt){
  __shared__ Response temp[NT];
  int bin=begin+blockIdx.x;
  unsigned i=threadIdx.x;
  temp[i]=batch(bin,group*NT+i,salt);
  __syncthreads();
  for(unsigned s=NT/2;s;s/=2){
    if(i<s)temp[i]=add(temp[i],temp[i+s]);
    __syncthreads();
  }
  if(!i)sums[blockIdx.x]=add(sums[blockIdx.x],temp[0]);
}
#endif
int main(int argc,char **argv){
  int groups=argc>1?atoi(argv[1]):64;
  unsigned salt=argc>2?strtoul(argv[2],nullptr,10):42;
  int first=argc>3?atoi(argv[3]):0;
  int n=argc>3?1:N;
  if(groups<=0||groups>4096||first<0||first>=N)return 2;
  auto t=std::chrono::steady_clock::now();
  std::vector<Response> sums(n);
#ifdef __CUDACC__
  Response *gpu;
  size_t bytes=n*sizeof(Response);
  CUDA(cudaMalloc(&gpu,bytes));
  CUDA(cudaMemset(gpu,0,bytes));
  for(int g=0;g<groups;g++){
    integrate<<<n,NT>>>(gpu,first,g,salt);
    if(g%64==63){CUDA(cudaDeviceSynchronize());fprintf(stderr,"%d / %d batches\n",g+1,groups);}
  }
  CUDA(cudaDeviceSynchronize());
  CUDA(cudaMemcpy(sums.data(),gpu,bytes,cudaMemcpyDeviceToHost));
  CUDA(cudaFree(gpu));
#else
  for(int i=0;i<n;i++){
    for(int g=0;g<groups;g++){
      Response temp[NT];
      for(int k=0;k<NT;k++)temp[k]=batch(first+i,g*NT+k,salt);
      for(int s=NT/2;s;s/=2)for(int k=0;k<s;k++)temp[k]=add(temp[k],temp[k+s]);
      sums[i]=add(sums[i],temp[0]);
    }
  }
#endif
  double duration=std::chrono::duration<double>(std::chrono::steady_clock::now()-t).count();
  fprintf(stderr,"%d bins, %d paths/bin, %.3f s\n",n,NT*BATCH*groups,duration);
  float a=1.f/(NT*BATCH*groups);
  for(auto &p:sums){
    p.r*=a;p.g*=a;p.b*=a;p.d*=a;
    if(!(p.r>=p.g&&p.g>=p.b&&p.b>=0&&p.d>=0&&p.d<=1.0001f&&p.r<20.f))return 4;
  }
  if(fwrite(sums.data(),sizeof(Response),n,stdout)!=size_t(n))return 5;
  return 0;
}
