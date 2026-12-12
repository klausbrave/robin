// Angular transmission through a porous, absorbing sheet of keratin.
// All optical depths, phase function and albedos here are artistic starting
// values. The solution is a rendering approximation, not a species measurement.
// GPU: nvcc -O3 -arch=native scripts/feather-light.cu -o /tmp/feather-light
// CPU verification: c++ -std=c++17 -O3 -x c++ scripts/feather-light.cu -o /tmp/feather-light
// /tmp/feather-light 8192 > src/feather-light.json  (8192 groups of 256 paths/cell)
#include <cmath>
#include <cstdio>
#include <cstdlib>
#include <vector>
#ifdef __CUDACC__
#include <cuda_runtime.h>
#define HD __host__ __device__
#else
#define HD
#endif
constexpr int NX=16, NY=10, NT=256;
struct Light {float r,g,b,straight;};
HD Light add(Light a,Light b){return {a.r+b.r,a.g+b.g,a.b+b.b,a.straight+b.straight};}
HD float u01(unsigned &rnd){
    rnd=rnd*747796405u+2891336453u;
    unsigned v=((rnd>>((rnd>>28)+4))^rnd)*277803737u;
    return float(((v>>22)^v)>>9)*1.19209289551e-7f+5.96046447754e-8f;
}
HD Light transport(int bin, unsigned index) {
    unsigned seed=(bin+41)*0x94d049bbu+index*0x9e3779b9u;
    float mu=(bin%NX+.5f)/NX, t=(bin/NX+.5f)/NY;
    // Draw a different column depth for each incident ray. Near the free
    // edge, gaps between sparse branches let unscattered light through.
    float depth=(.42f+4.45f*t*t)*(.70f+.60f*u01(seed));
    if(u01(seed)<.086f*(1.f-t)*(1.f-t))depth*=.08f;
    float z=0.f;
    Light w{1,1,1,1};
    for(int n=0;n<32;n++){
        z-=mu*logf(u01(seed));
        if(z>=depth)return w;
        if(z<0.f)break;
        w.r*=.77f;w.g*=.656f;w.b*=.50f;w.straight=0;
        // Sample the phase function in the frame of the previous segment.
        const float g=.56f;
        float q=(1-g*g)/(1-g+2*g*u01(seed));
        float ct=(1+g*g-q*q)/(2*g);
        mu=mu*ct+sqrtf(fmaxf(0,(1-ct*ct)*(1-mu*mu)))*cosf(6.2831853f*u01(seed));
        mu=fminf(1.f,fmaxf(-1.f,mu));
    }
    return {0,0,0,0};
}
#ifdef __CUDACC__
__global__ void trace(Light *out) {
    __shared__ Light temp[NT];
    unsigned i=threadIdx.x;
    temp[i]=transport(blockIdx.y,blockIdx.x*NT+i);
    __syncthreads();
    for(unsigned stride=NT/2;stride;stride/=2){
        if(i<stride)temp[i]=add(temp[i],temp[i+stride]);
        __syncthreads();
    }
    if(!i)out[blockIdx.y*gridDim.x+blockIdx.x]=temp[0];
}
#endif
int main(int argc,char**argv){
    int groups=argc==2?atoi(argv[1]):8192;
    if(groups<1||groups>65536)return 2;
    std::vector<Light> sums(groups*NX*NY);
#ifdef __CUDACC__
    Light *device=nullptr;
    size_t bytes=sums.size()*sizeof(Light);
    if(cudaMalloc(&device,bytes)!=cudaSuccess)return 3;
    trace<<<dim3(groups,NX*NY),NT>>>(device);
    if(cudaDeviceSynchronize()!=cudaSuccess)return 4;
    if(cudaMemcpy(sums.data(),device,bytes,cudaMemcpyDeviceToHost)!=cudaSuccess)return 5;
    cudaFree(device);
#else
    for(int b=0;b<NX*NY;b++)
        for(int g=0;g<groups;g++){
            Light a{};
            for(int i=0;i<NT;i++)a=add(a,transport(b,g*NT+i));
            sums[b*groups+g]=a;
        }
#endif
    printf("{\"width\":%d,\"height\":%d,\"samplesPerCell\":%d,\"rgba16\":[\n",NX,NY,NT*groups);
    for(int b=0;b<NX*NY;b++){
        double total[4]={};
        for(int g=0;g<groups;g++){
            auto v=sums[b*groups+g];
            total[0]+=v.r;total[1]+=v.g;total[2]+=v.b;total[3]+=v.straight;
        }
        for(int c=0;c<4;c++)printf("%d%s",int(.5+65535*total[c]/(groups*NT)),(c==3 && b==NX*NY-1)?"":",");
        if(b%NX==NX-1)puts("");
    }
    puts("]}");
}
