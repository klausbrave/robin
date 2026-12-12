// nvcc -O3 -std=c++17 -arch=native woodland-transport.cu -o daylight
// daylight woodland.scene {0=flight,1=perch} spp bounces seed out.f32
// Independent at every probe. Scene coordinates are metres, +Y up.
// The renderer samples the six diffuse irradiances using its perturbed normal.
// Direct daylight visibility is a separate channel, never added to bounce.
#include "transport-bvh.h"

constexpr int W=40,H=22,D=28,PROBES=W*H*D;
constexpr float PI=3.14159265358979f;
struct Scene {
  const Node* nodes;
  const Triangle* tri;
  const Site* site;
  const float4* sky;
  P sun;
  int nn,w,h;
};
struct Surface {
  P p,n,k;
  int leaf;
};
__device__ P had(P a,P b){return {a.x*b.x,a.y*b.y,a.z*b.z};}
__device__ P unit(P v){return v*rsqrtf(fmaxf(1.e-22f,dot(v,v)));}
__device__ float random1(unsigned& state){
  state+=0x9e3779b9u;
  return float(mixBits(state)>>8)*0x1.0p-24f;
}

// With vis=true return the first opaque hit or accumulated leaf throughput.
// The wing, body and moving toes are handled by the WebGL shadow pass.
// In canopy-only mode ignore the twig too. Its own shadow is drawn live.
template<bool vis, bool canopyOnly=false>
__device__ float cast(Scene s,P o,P d,Surface& result){
  P inv{1.f/(d.x+1.e-20f),1.f/(d.y+1.e-20f),1.f/(d.z+1.e-20f)};
  float closest=70,light=1;
  int id=-1;
  for(int i=0;i<s.nn;){
    Node box=s.nodes[i];const P a=box.min-o,b=box.max-o;
    P l=lo(had(a,inv),had(b,inv)),h=hi(had(a,inv),had(b,inv));
    const float enter=fmaxf(0,fmaxf(l.x,fmaxf(l.y,l.z)));
    const float leave=fminf(closest,fminf(h.x,fminf(h.y,h.z)));
    if(enter>leave){i=box.skip<0?i+1:box.skip;continue;}
    if(box.skip<0){
      for(int j=box.begin;j<box.begin-box.skip;j++){
        Triangle t=s.tri[j];
        if(canopyOnly&&t.t<-.5f)continue;
        const float det=-dot(d,t.n);
        if(fabsf(det)<5.e-13f)continue;
        P q=o-t.p;float r=dot(q,t.n)/det;
        if(r<=.000025f||r>=closest)continue;
        P w=cross(q,d);
        float u=dot(t.b,w)/det,v=-dot(t.a,w)/det;
        if(u<0||v<0||u+v>1)continue;
        if(vis){
          if(t.t<.5f)return 0.f;
          light*=.16f+.09f*fabsf(dot(unit(t.n),d));
          if(light<.001f)return 0;
        }else{closest=r;id=j;}
      }
    }
    i++;
  }
  if(vis)return light;
  if(id<0)return 0;
  Triangle t=s.tri[id];
  result.p=o+d*closest;
  result.n=unit(t.n)*copysignf(1.f,-dot(d,t.n));
  result.k=s.site[t.own].n;
  result.leaf=(t.t>.5f);
  return 1;
}

__device__ P hemisphere(Scene s,P d){
  float u=atan2f(d.z,d.x)/6.2831853f+.39814f;
  int x=int((u-floorf(u))*s.w),y=int((.5f-asinf(fminf(1,fmaxf(-1,d.y)))/PI)*s.h);
  float4 a=s.sky[min(s.h-1,max(0,y))*s.w+min(s.w-1,x)];
  // Broad cool skylight, with diffuse forest colour in the HDR panorama.
  // Limit the tiny disk in the map since we trace a separate solar source.
  P env=lo({a.x,a.y,a.z},{3.f,3.5f,4.f});
  return env*.72f+P{.19f,.257f,.406f}*(.27f+.73f*fmaxf(0,d.y));
}

__device__ P indirect(Scene s,P o,P d,unsigned seed,int bounces){
  P sum{},weight{1,1,1};
  for(int hop=0;hop<=bounces;hop++){
    Surface hit;
    if(!cast<false>(s,o,d,hit))return sum+had(weight,hemisphere(s,d));
    if(hop==bounces)break;
    weight=had(weight,hit.k);
    float mu=dot(hit.n,s.sun);
    float direct=fmaxf(0,mu)+(hit.leaf?.39f*fmaxf(0,-mu):0);
    if(direct>.00001f){
      Surface tmp;
      float gate=cast<true>(s,hit.p+s.sun*.000056f,s.sun,tmp);
      sum=sum+had(weight,{3.94f,3.02f,1.94f})*(direct*gate/PI);
    }
    if(hit.leaf){
      // A fraction of the diffuse light crosses a leaf. Flip the sampling
      // hemisphere stochastically rather than adding a duplicate bright path.
      weight=weight*1.12f;
      if(random1(seed)<.268f)hit.n=hit.n*(-1);
    }
    o=hit.p+hit.n*.000058f;
    d=sampleRay(int(random1(seed)*16777216.f),16777216,hit.n,mixBits(seed^0x64353u));
  }
  return sum;
}

__device__ float globalSum(float v){
  for(int j=16;j>=1;j/=2)v+=__shfl_down_sync(0xffffffff,v,j);
  return v;
}

__global__ void probe(Scene scene,int close,int rays,int hops,unsigned seed,float4* image,int first){
  int k=first+blockIdx.x,lane=threadIdx.x,side=threadIdx.y;
  if(k>=PROBES)return;
  int x=k%W,y=(k/W)%H,z=k/(W*H);
  P cell{float(x)/(W-1),float(y)/(H-1),float(z)/(D-1)};
  P o=close?P{-.108f,-.028f,-.100f}+had(cell,{.266f,.168f,.294f}):
      P{-5.f,-.36f,-3.1f}+had(cell,{9.6f,1.90f,3.85f});
  // Voxel centres within the cylindrical contact segment are lifted to
  // the surface. Interior samples would otherwise leak a hollow black core.
  if(close){
    P axis=unit({-.51f,0,-1.f}),mid{0,-.010f,0};
    float length=dot(o-mid,axis);
    P c=mid+axis*length;
    if(length>-.121f&&length<.015f&&dot(o-c,o-c)<.0102f*.0102f)
      o=c+unit(o-c+P{0,1.e-6f,0})*.01028f;
  }
  P n=side<2?P{1,0,0}:side<4?P{0,1,0}:P{0,0,1};
  if(side&1)n=n*(-1);
  unsigned salt=mixBits(seed+unsigned(k*6+side)*1597334677u);
  P radiance{};
  float open=0;
  const int samples=128;
  for(int j=lane;j<samples;j+=32){
    float theta=6.2831853f*radical(unsigned(j)^salt);
    float radius=sqrtf((j+.5f)/samples);
    // The aperture plus a mild spatial prefilter stabilise sparse leaves.
    P tangent=unit(cross(scene.sun,P{0,0,1})),bitangent=cross(scene.sun,tangent);
    P jitter=tangent*(radius*cosf(theta))+bitangent*(radius*sinf(theta));
    Surface discard;
    open+=cast<true,true>(scene,o+jitter*(close?.011f:.093f),unit(scene.sun+jitter*.00465f),discard);
  }
  for(int j=lane;j<rays;j+=32){
    P ray=sampleRay(j,rays,n,salt);
    radiance=radiance+indirect(scene,o,ray,mixBits(salt+j),hops);
  }
  float4 val=make_float4(globalSum(radiance.x)/rays,globalSum(radiance.y)/rays,
                         globalSum(radiance.z)/rays,globalSum(open)/samples);
  if(!lane)image[side*PROBES+k]=val;
}

template<class T>T* upload(const vector<T>& items){
  T* p;
  GPU(cudaMalloc(&p,items.size()*sizeof(T)));
  GPU(cudaMemcpy(p,items.data(),items.size()*sizeof(T),cudaMemcpyHostToDevice));
  return p;
}
template<class T>void readBlock(FILE* f,T* p,int n){
  if(fread(p,sizeof(T),n,f)!=size_t(n))throw std::runtime_error("short read");
}
int main(int argc,char** argv){
  if(argc!=7){fprintf(stderr,"daylight woodland.scene local spp hops seed out.f32\n");return 2;}
  int local=atoi(argv[2]),rays=atoi(argv[3]),hops=atoi(argv[4]);
  if(local<0||local>1||rays<1||hops<0||hops>8)return 2;
  unsigned seed=unsigned(atoi(argv[5]));
  auto start=std::chrono::steady_clock::now();
  FILE* f=fopen(argv[1],"rb");if(!f)return 3;
  unsigned h[4];P sun;
  readBlock(f,h,4);readBlock(f,&sun,1);
  vector<Site> sites(h[0]);vector<uint32_t> index(h[1]);vector<float4> map(h[2]*h[3]);
  readBlock(f,sites.data(),h[0]);readBlock(f,index.data(),h[1]);readBlock(f,map.data(),map.size());fclose(f);
  BVH tree(sites,index);
  Scene s{upload(tree.nodes),upload(tree.faces),upload(sites),upload(map),sun,
          int(tree.nodes.size()),int(h[2]),int(h[3])};
  vector<float4> v(PROBES*6);float4* pixels=upload(v);
  printf("%i probes x 6 directions x %i paths (%i bounces) %zu triangles\n",PROBES,rays,hops,tree.faces.size());fflush(stdout);
  for(int start=0;start<PROBES;start+=1024){
    probe<<<1024,dim3(32,6)>>>(s,local,rays,hops,seed,pixels,start);
    GPU(cudaGetLastError());GPU(cudaDeviceSynchronize());
    if(start%4096==0){printf("%i / %i\n",start,PROBES);fflush(stdout);}
  }
  GPU(cudaMemcpy(v.data(),pixels,v.size()*sizeof(float4),cudaMemcpyDeviceToHost));
  FILE* out=fopen(argv[6],"wb");
  if(!out||fwrite(v.data(),sizeof(float4),v.size(),out)!=v.size())return 4;
  fclose(out);
  printf("%.3f s\n",std::chrono::duration<double>(std::chrono::steady_clock::now()-start).count());
}
