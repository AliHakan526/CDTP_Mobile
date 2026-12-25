// g++ -O2 -std=c++17 tests/markers.cpp modules/robot/ios/DengeMarkers.cpp -o /tmp/testmarkers && /tmp/testmarkers
#include "../modules/robot/ios/DengeMarkers.h"
#include <algorithm>
#include <cassert>
#include <cmath>
#include <cstdio>
#include <random>
#include <vector>
constexpr int W=720,H=1280;
using Frame=std::vector<unsigned char>;
// Marker rows, white = 1. Kept apart from the detector's own table on purpose.
const char *front[]={"0000","1111","1001","1010"};   // id 1, box front
const char *robot[]={"1111","1001","1001","0001"};   // id 10, robot front
const char *other[]={"1010","0101","1010","0101"};   // not ours
// Pastes a flat marker card with side `size` px, turned and foreshortened.
void paste(Frame &f,const char **rows,double cx,double cy,double size,double turn,double squeeze,double corners[8]) {
  const double c=std::cos(turn),s=std::sin(turn);
  const double sx[]={-1,1,1,-1},sy[]={-1,-1,1,1};
  for(int i=0;i<4;i++) {
    const double u=sx[i]*size/2,v=sy[i]*size/2;
    corners[2*i]=cx+(c*u-s*v)*squeeze; corners[2*i+1]=cy+s*u+c*v;
  }
  for(int y=0;y<H;y++)for(int x=0;x<W;x++) {
    double total=0;
    for(int k=0;k<16;k++) {
      const double px=(x+(k%4+.5)/4-cx)/squeeze,py=y+(k/4+.5)/4-cy;
      const double u=(c*px+s*py)/size*6+3,v=(-s*px+c*py)/size*6+3;
      if(u<-1||v<-1||u>=7||v>=7)total+=f[y*W+x];
      else if(u<0||v<0||u>=6||v>=6)total+=230;
      else if(u<1||v<1||u>=5||v>=5)total+=20;
      else total+=rows[int(v)-1][int(u)-1]=='1'?230:20;
    }
    f[y*W+x]=(unsigned char)(total/16);
  }
}
int main() {
  std::mt19937 rng(42);
  std::normal_distribution<double> noise(0,4);
  double out[81],a[8],b[8];
  for(double size:{24.,40.,80.,220.})for(double turn:{0.,.7,1.9,3.4}) {
    Frame f(W*H,120);
    paste(f,front,220,500,size,turn,.75,a);
    paste(f,robot,220,900,size,-turn,1,b);
    paste(f,other,560,300,60,turn,1,out);
    for(auto &p:f)p=(unsigned char)std::clamp(p+noise(rng),0.,255.);
    const int n=DengeDetect(f.data(),W,H,W,double(W)/H,out,9);
    assert(n==2);
    for(int i=0;i<n;i++) {
      const double *truth=out[9*i]==1?a:b;
      assert(out[9*i]==1||out[9*i]==10);
      for(int k=0;k<4;k++)
        assert(std::hypot(out[9*i+1+2*k]*W-truth[2*k],out[9*i+2+2*k]*H-truth[2*k+1])<.6);
    }
    // A square preview crops the frame and rescales the fractions.
    assert(DengeDetect(f.data(),W,H,W,1,out,9)>=1);
    assert(std::abs(out[1]*W-a[0])<.6&&std::abs(out[2]*W+(H-W)/2-a[1])<.6);
    // A finger over one corner hides the marker instead of guessing.
    for(int y=0;y<H;y++)for(int x=0;x<W;x++)
      if(std::hypot(x-a[0],y-a[1])<size*.35)f[y*W+x]=150;
    const int left=DengeDetect(f.data(),W,H,W,double(W)/H,out,9);
    assert(left==1&&out[0]==10);
  }
  Frame blank(W*H,90);
  assert(DengeDetect(blank.data(),W,H,W,double(W)/H,out,9)==0);
  for(auto &p:blank)p=(unsigned char)(rng()&255);
  assert(DengeDetect(blank.data(),W,H,W,double(W)/H,out,9)==0);
  puts("Markers ok");
}
