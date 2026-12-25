#include "../modules/robot/ios/DengeFlow.h"
#include <cassert>
#include <cmath>
#include <cstdio>
#include <random>
#include <vector>
int main(){
  constexpr int w=320,h=480;
  std::vector<unsigned char> a(w*h,15),b(w*h,15),blank(w*h,15);
  std::mt19937 rng(42);
  for(int y=120;y<360;y++)for(int x=80;x<240;x++){
    a[y*w+x]=rng()%256;
    b[(y+2)*w+x+3]=a[y*w+x];
  }
  double boxes[]={.25,.25,.5,.5,.375,.28,.25,.15},result[18];
  auto state=DengeCreate();
  DengeFrame(state,a.data(),w,h,w,double(w)/h,boxes,1,result);
  assert(result[5]>.95 && result[14]>.95);
  DengeFrame(state,b.data(),w,h,w,double(w)/h,boxes,0,result);
  for(int i:{0,9}){
    double dx=(result[i]-boxes[i?4:0])*w,dy=(result[i+1]-boxes[i?5:1])*h;
    printf("Track %d translation %.2f %.2f confidence %.2f\n",i/9,dx,dy,result[i+5]);
    assert(std::abs(dx-3)<1 && std::abs(dy-2)<1 && result[i+5]>=.32);
  }
  DengeFrame(state,blank.data(),w,h,w,double(w)/h,boxes,0,result);
  assert(result[5]==0 && result[14]==0);
  DengeFrame(state,a.data(),w,h,w,double(w)/h,boxes,1,result);
  assert(result[5]>.95);
  DengeDestroy(state);
}
