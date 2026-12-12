// Local sky visibility at four heights on the posed contour layers.
// Same geometry, ray set and estimator on CPU and CUDA.
// nvcc -O3 -arch=native -std=c++17 feather-visibility.cu -o visibility
// c++ -x c++ -O3 -std=c++17 feather-visibility.cu -o reference
// ./visibility bed.bin pose samples seed output [stride]
#include "transport-bvh.h"
constexpr float cap=5.0f; // mm. Stop after the local stack.
HD float faceTransmission(Triangle t,P origin,P d,int source){
  if(t.own==source)return 1;
  const float det=-dot(d,t.n);
  if(fabsf(det)<1e-10f)return 1;
  P q=origin-t.p;float r=dot(q,t.n)/det;
  if(r<.003f||r>=cap)return 1;
  P w=cross(q,d);
  float u=dot(t.b,w)/det,v=-dot(t.a,w)/det;
  // p + u*a + v*b = origin + r*d. The double-sided hit uses
  // u=dot(q,cross(d,b))/det and v=dot(d,cross(q,a))/det.
  if(u<0||v<0||u+v>1)return 1;
  float through=t.t+u*t.dt+v*t.du;
  if(through<.001f)return 0;
  float mu=fabsf(det)/sqrtf(dot(t.n,t.n));
  float thin=through*(.70f+.30f*mu);
  float fade=fmaxf(0.f,(r-2.95f)/(cap-2.95f));
  return thin+(1-thin)*fade*fade*(3-2*fade);
}
HD float trace(const Node* nodes,int nn,const Triangle* faces,P o,P d,int own){
  P inv{1.f/(d.x+1.e-20f),1.f/(d.y+1.e-20f),1.f/(d.z+1.e-20f)};
  float val=1;
  for(int i=0;i<nn;){
    Node box=nodes[i];const P a=box.min-o,b=box.max-o;
    P s{a.x*inv.x,a.y*inv.y,a.z*inv.z},t{b.x*inv.x,b.y*inv.y,b.z*inv.z};
    P l=lo(s,t),h=hi(s,t);
    const float near=fmaxf(0,fmaxf(l.x,fmaxf(l.y,l.z)));
    const float far=fminf(cap,fminf(h.x,fminf(h.y,h.z)));
    int skip=box.skip;
    if(near>far){i=skip<0?i+1:skip;continue;}
    if(skip<0){
      for(int k=box.begin;k<box.begin-skip;k++){
        val*=faceTransmission(faces[k],o,d,own);
        if(val<.001f)return 0;
      }
    }
    i++;
  }
  return val;
}
HD float lift(int h){return h==0?.018f:h==1?.11f:h==2?.37f:.97f;}
HD float integrate(Site s,int h,const Node* nodes,int nn,const Triangle* faces,int spp,
                   unsigned seed,int first,int delta){
  const P o=s.p+s.n*lift(h);float sum=0;
  for(int i=first;i<spp;i+=delta)
    sum+=trace(nodes,nn,faces,o,sampleRay(i,spp,s.n,seed),int(s.own));
  return sum;
}
#ifdef __CUDACC__
__global__ void evaluate(const Site* samples,int count,int stride,const Node* nodes,int nn,
                         const Triangle* faces,int spp,uint32_t seed,float* result,int start){
  const int h=threadIdx.y,lane=threadIdx.x,k=start+blockIdx.x;
  if(k>=count)return;
  const int id=k*stride;
  float value=integrate(samples[id],h,nodes,nn,faces,spp,mixBits(seed+id),lane,32);
  for(int j=16;j>=1;j>>=1)value+=__shfl_down_sync(0xffffffff,value,j);
  if(!lane)result[k*4+h]=value/spp;
}
#endif
void check(){
  Triangle t{{0,0,1},2,{1,0,0},.5,{0,1,0},.3,{0,0,1},-.2};
  auto close=[](float a,float b){if(fabsf(a-b)>.00001f)throw std::runtime_error("analytic check");};
  close(faceTransmission(t,{.2,.1,0},{0,0,1},3),.54);
  close(faceTransmission(t,{.2,.1,2},{0,0,-1},3),.54);
  close(faceTransmission(t,{.2,.1,0},{0,0,1},2),1);
  close(faceTransmission(t,{.8,.4,0},{0,0,1},3),1);
}
template<class T>void load(FILE* f,T* dst,size_t count){
  if(fread(dst,sizeof(T),count,f)!=count)throw std::runtime_error("incomplete input");
}
int main(int argc,char** argv){
  check();if(argc==2)return 0;
  if(argc<6){fprintf(stderr,"visibility bed.bin pose samples seed out [stride]\n");return 2;}
  auto t0=std::chrono::steady_clock::now();
  const int pose=atoi(argv[2]),spp=atoi(argv[3]),stride=argc>6?atoi(argv[6]):1;
  if(stride<1||spp<1||spp>65536)return 3;
  uint32_t seed=unsigned(atoi(argv[4]));
  FILE* f=fopen(argv[1],"rb");if(!f)return 4;
  unsigned header[7];load(f,header,7);
  int vertices=header[2],queries=header[3],nf=header[4],groups=header[5],states=header[6];
  if(header[0]!=0x57494e47||header[1]!=2||pose<0||pose>=states)return 5;
  vector<uint32_t> end(groups),indices(nf*3);
  vector<float> weights(groups*states*5);
  vector<Site> sites(vertices);
  vector<P> shapes(vertices*5);
  load(f,end.data(),groups);load(f,weights.data(),weights.size());load(f,sites.data(),vertices);
  load(f,shapes.data(),shapes.size());load(f,indices.data(),indices.size());fclose(f);
  for(int i=0,j=0;i<vertices;i++){
    while(i>=int(end[j]))j++;
    for(int d=0;d<5;d++)
      sites[i].p=sites[i].p+shapes[i*5+d]*weights[(pose*groups+j)*5+d];
  }
  BVH bvh(sites,indices);
  const int count=(queries+stride-1)/stride,nn=int(bvh.nodes.size());
  auto t1=std::chrono::steady_clock::now();
  vector<float> output(count*4);
#ifdef __CUDACC__
  Site* s;Node* n;Triangle* t;float* out;
  GPU(cudaMalloc(&s,sites.size()*sizeof(Site)));GPU(cudaMalloc(&n,nn*sizeof(Node)));
  GPU(cudaMalloc(&t,bvh.faces.size()*sizeof(Triangle)));GPU(cudaMalloc(&out,output.size()*4));
  GPU(cudaMemcpy(s,sites.data(),sites.size()*sizeof(Site),cudaMemcpyHostToDevice));
  GPU(cudaMemcpy(n,bvh.nodes.data(),nn*sizeof(Node),cudaMemcpyHostToDevice));
  GPU(cudaMemcpy(t,bvh.faces.data(),bvh.faces.size()*sizeof(Triangle),cudaMemcpyHostToDevice));
  for(int i=0;i<count;i+=16384){
    evaluate<<<std::min(count-i,16384),dim3(32,4)>>>(s,count,stride,n,nn,t,spp,seed,out,i);
    GPU(cudaGetLastError());GPU(cudaDeviceSynchronize());
  }
  GPU(cudaMemcpy(output.data(),out,output.size()*4,cudaMemcpyDeviceToHost));
  GPU(cudaFree(s));GPU(cudaFree(n));GPU(cudaFree(t));GPU(cudaFree(out));
#else
  for(int i=0;i<count;i++){
    int id=i*stride;
    for(int h=0;h<4;h++)output[i*4+h]=integrate(sites[id],h,bvh.nodes.data(),nn,
      bvh.faces.data(),spp,mixBits(seed+id),0,1)/spp;
  }
#endif
  double sum=0;
  for(float a:output){
    if(!(a>=0&&a<=1.00001f))throw std::runtime_error("invalid visibility");
    sum+=a;
  }
  FILE* o=fopen(argv[5],"wb");if(!o)return 6;
  if(fwrite(output.data(),4,output.size(),o)!=output.size())return 7;
  fclose(o);
  using Seconds=std::chrono::duration<double>;
  fprintf(stderr,"pose=%d spp=%d samples=%d rays=%lld BVH=%d build=%.2f solve=%.3f mean=%.6f\n",
    pose,spp,count,4ll*count*spp,nn,Seconds(t1-t0).count(),Seconds(std::chrono::steady_clock::now()-t1).count(),sum/output.size());
}
