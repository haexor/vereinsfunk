#version 300 es
precision highp float;
in vec2 uv; out vec4 outColor;
uniform float uTime; uniform vec2 uTilt; uniform int uStyle; uniform vec3 uA, uB; uniform sampler2D uPerson, uText;
#define PI 3.14159265
mat2 rot(float a){float c=cos(a),s=sin(a);return mat2(c,-s,s,c);}
float h1(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
vec2 h2(vec2 p){vec3 q=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973));q+=dot(q,q.yzx+33.33);return fract((q.xx+q.yz)*q.zy);}
float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h1(i),h1(i+vec2(1,0)),f.x),mix(h1(i+vec2(0,1)),h1(i+1.),f.x),f.y);}
float fbm(vec2 p){float v=0.,a=.5;for(int i=0;i<5;i++){v+=a*noise(p);p=rot(.6)*p*2.03+7.1;a*=.5;}return v;}
vec3 pal(float t){return .5+.5*cos(6.2832*(t+vec3(0.,.33,.67)));}
// x: Abstand zur Zellgrenze, yz: Zelle
vec3 voro(vec2 p){vec2 n=floor(p),f=fract(p),mg=vec2(0),mr=vec2(0);float md=8.;
  for(int j=-1;j<=1;j++)for(int i=-1;i<=1;i++){vec2 g=vec2(i,j),r=g+h2(n+g)-f;float d=dot(r,r);if(d<md){md=d;mr=r;mg=g;}}
  md=8.;for(int j=-2;j<=2;j++)for(int i=-2;i<=2;i++){vec2 g=mg+vec2(i,j),r=g+h2(n+g)-f;if(dot(mr-r,mr-r)>1e-5)md=min(md,dot(.5*(mr+r),normalize(r-mr)));}
  return vec3(md,n+mg);}
// Studiolicht: weiche Leuchten, die sich in Metall und Kristall spiegeln
float env(vec2 a){return .16+1.5*pow(.5+.5*sin(a.x*4.2+a.y*1.7),7.)+.9*pow(.5+.5*sin(a.y*5.3-a.x*2.6+1.3),12.)+.25*smoothstep(-.4,1.,a.y);}
// Glitzer: jede Flocke hat eine eigene Neigung und blitzt nur, wenn sie das Licht trifft
vec3 glitter(vec2 p,float scale,float density,float rainbow,vec3 tint){
  vec3 v=voro(p*scale);float id=h1(v.yz+3.7);if(id>density)return vec3(0);
  vec2 n=(h2(v.yz+11.)-.5)*2.;
  vec2 light=uTilt*1.5+vec2(sin(uTime*.55+p.y*2.2),cos(uTime*.43+p.x*2.6))*.75;
  float s=exp(-dot(n-light,n-light)*9.);
  float shape=smoothstep(.03,.12,v.x);
  vec3 c=mix(tint,pal(id*7.+dot(n,light)*.6)*1.5,rainbow);
  return c*(s*6.+.05)*shape*(.4+h1(v.yz+5.));}
// Blitzende Sterne mit Lichtkreuz
vec3 stars(vec2 p,float scale,float amount,vec3 tint,float drift){
  vec3 sum=vec3(0);p.y+=uTime*drift;vec2 q=p*scale,c=floor(q);
  for(int j=-1;j<=1;j++)for(int i=-1;i<=1;i++){vec2 g=c+vec2(i,j);float r=h1(g+1.3);if(r>amount)continue;
    vec2 d=q-g-(.2+.6*h2(g+2.));float ph=h1(g+9.);
    float tw=pow(.5+.5*sin(uTime*(1.1+ph*2.2)+ph*40.+uTilt.x*9.),5.)*(.35+.65*h1(g+4.));
    d*=rot(.12);float rr=length(d)+.004;
    float core=.0022/(rr*rr+.0009);
    float cross=.011*(exp(-abs(d.x)*7.)/(abs(d.y)*26.+.05)+exp(-abs(d.y)*7.)/(abs(d.x)*26.+.05));
    float fade=smoothstep(.95,.2,rr);
    sum+=(vec3(1.)*core+mix(vec3(1),tint,.55)*cross*4.+tint*.05*exp(-rr*7.))*tw*fade;}
  return sum;}
vec3 metal(vec2 p,vec2 n,vec3 lo,vec3 hi){float e=env(n+uTilt*1.1+vec2(p.x*.7,p.y*.5)+uTime*.05);return mix(lo,hi,clamp(e,0.,1.))+hi*max(e-1.,0.)*.9;}

// Schwebende Funken: speed > 0 steigt auf
vec3 dust(vec2 p,float speed,float amount,vec3 tint){vec3 c=vec3(0);
  for(int l=0;l<3;l++){float fl=float(l),sc=8.+fl*6.;vec2 e=vec2(p.x+sin(uTime*.8+p.y*6.+fl*2.)*.025+uTilt.x*.02*(fl+1.),p.y+uTime*speed*(1.+fl*.4))*sc;vec2 i=floor(e),d=fract(e)-(.25+.5*h2(i+fl*17.));float r=h1(i+fl*31.);
    if(r<amount)c+=tint*.010/(dot(d,d)+.004)*(.35+.65*sin(uTime*(2.+4.*r)+r*50.))*smoothstep(.5,.1,length(d));}
  return max(c,0.);}
vec3 bronze(vec2 p){ // gehaemmertes Metall, in den Fugen glueht es
  vec2 q=rot(.3)*p*7.;vec3 v=voro(q);vec2 n=(h2(v.yz)-.5)*1.7+(fbm(p*16.)-.5)*.5;
  vec3 c=metal(p,n,vec3(.045,.014,.005),vec3(.80,.36,.13))*(.30+.75*fbm(p*3.+4.));
  float heat=smoothstep(.38,.72,fbm(p*2.4+vec2(uTime*.05,uTime*.16)))*smoothstep(-.1,1.,p.y);
  c+=vec3(1.5,.42,.07)*exp(-v.x*26.)*heat*1.5+vec3(1.,.25,.03)*exp(-v.x*6.)*heat*.35;
  return c+dust(p,.07,.16,vec3(1.4,.6,.2))*.7;}
vec3 silver(vec2 p){ // geschliffenes Eis, durch das Licht wandert
  vec2 q=rot(-.5)*p;vec3 v=voro(q*vec2(1.5,3.6)+2.);vec2 n=(h2(v.yz)-.5)*2.2;
  float brush=noise(rot(n.x*2.)*p*vec2(240.,5.))-.5;
  vec3 c=metal(p,n+brush*.35,vec3(.018,.028,.048),vec3(.62,.74,.88));c*=c*.5+.55;
  float run=exp(-pow(fract(h1(v.yz)+p.y*.35-uTime*.12)-.5,2.)*50.);
  c+=vec3(.65,.88,1.)*exp(-v.x*55.)*(.25+1.6*run)+vec3(.35,.65,1.)*exp(-v.x*9.)*run*.35;
  c+=pal(p.x*.8+p.y*.6+uTilt.x+uTime*.05)*.08;
  return c+glitter(p,85.,.55,.45,vec3(.85,.95,1.))*1.1+dust(p,-.05,.2,vec3(.7,.9,1.1))*.6;}
vec3 gold(vec2 p){ // fluessiges Gold, Strahlen, aufsteigender Goldstaub
  vec2 q=p-vec2(.5,.48);float r=length(q),a=atan(q.y,q.x);
  vec2 w=vec2(fbm(p*2.6+uTime*.07),fbm(p*2.6+vec2(4.,-uTime*.09)));
  float h=fbm(p*2.2+w*2.2),hx=fbm(p*2.2+vec2(.02,0)+w*2.2),hy=fbm(p*2.2+vec2(0,.02)+w*2.2);
  vec2 n=vec2(hx-h,hy-h)*34.;
  vec3 c=metal(p,n,vec3(.055,.020,.002),vec3(1.,.64,.15));c*=.35+.75*smoothstep(.25,.7,h);
  float ray=pow(noise(vec2(a*7.+uTime*.12,1.)),3.)+pow(noise(vec2(a*17.-uTime*.17,5.)),4.);
  c+=vec3(1.4,.85,.28)*ray*exp(-r*2.)*1.3+vec3(1.3,.8,.3)*exp(-r*5.)*.7;
  return c+glitter(p,62.,.6,.10,vec3(1.,.82,.42))*1.2+glitter(p+4.,120.,.5,.1,vec3(1.,.9,.6))*.6+dust(p,.10,.32,vec3(1.6,1.,.35))*.9;}
float shard(vec2 p,out vec2 n,out float edge){vec3 v=voro(rot(.55)*p*vec2(2.1,5.2));n=(h2(v.yz+.5)-.5)*2.6;edge=exp(-v.x*42.);return h1(v.yz+8.);}
vec3 crystal(vec2 p){ // Kristall, bricht Licht in Farben
  vec3 c=vec3(0);vec2 n;float ed;vec2 q=p-vec2(.5,.5);q*=1.+.35*dot(q,q);
  float s=shard(q+3.,n,ed);vec2 off=n*.035;
  for(int i=0;i<3;i++){vec2 m;float e2;float o=1.+float(i)*.28;float s2=shard((q+off*o)*1.55+9.,m,e2);
    float l=env(n*.8+m*.7+uTilt*1.8+vec2(uTime*.12,p.y)+float(i)*.10);c[i]=l*.62+e2*.35*l+s2*.05;}
  vec3 tint=mix(uA*1.6+.02,uB,.2+.55*s);c=pow(max(c,0.),vec3(1.5))*1.25;
  c=c*mix(tint,vec3(1.),.22)+pal(s*2.+n.x*.35+uTilt.x*.8+uTime*.06)*pow(max(c.g,0.),1.6)*.55;
  c+=mix(uB,vec3(1),.5)*ed*(.12+.9*env(n+uTilt*2.4+uTime*.16));
  return c+glitter(p,80.,.4,.8,vec3(1))*1.1+dust(p,.05,.22,uB*1.2+.3)*.8;}
vec3 fire(vec2 p){ // Flammen und Funken
  vec2 q=vec2(p.x-.5,1.-p.y);float t=uTime*.55;
  vec2 w=vec2(fbm(q*3.+vec2(0.,-t*1.6)),fbm(q*3.+vec2(5.2,-t*1.9)));
  float f=fbm(q*vec2(4.2,2.3)+w*1.7+vec2(uTilt.x*.4,-t*2.4));
  float body=smoothstep(.0,1.05,f*1.75-q.y*.80+abs(q.x)*1.0-.26);
  float hot=pow(clamp(body,0.,1.),1.6);
  vec3 c=vec3(.035,.006,.004)+vec3(1.5,.18,.02)*hot+vec3(1.3,.75,.08)*pow(hot,3.)*1.3+vec3(1.,.9,.6)*pow(hot,8.)*1.4;
  for(int l=0;l<3;l++){float fl=float(l);float sc=9.+fl*6.;vec2 e=vec2(p.x+sin(uTime*.9+p.y*6.+fl*2.)*.025,p.y+uTime*(.16+.07*fl))*sc;vec2 i=floor(e);vec2 d=fract(e)-(.25+.5*h2(i+fl*17.));float r=h1(i+fl*31.);
    if(r<.33)c+=vec3(1.7,.62,.12)*.010/(dot(d*vec2(1.6,1.),d*vec2(1.6,1.))+.004)*(.35+.65*sin(uTime*6.*r+r*50.))*smoothstep(.5,.1,length(d));}
  return max(c,0.);}
vec3 storm(vec2 p){ // Blitze in Gewitterwolken
  float m=fbm(p*2.6+vec2(uTime*.05,-uTime*.07)+fbm(p*3.+uTime*.06)*1.3);
  vec3 c=uA*.10+mix(uA*1.2,uB,.30)*pow(m,3.2)*2.2;
  for(int i=0;i<4;i++){float f=float(i),beat=uTime*(.42+.09*f)+f*.37,k=floor(beat),ph=fract(beat);
    float x0=(i<2?.10:.90)+(h1(vec2(k,f))-.5)*.34;float y=p.y*2.4;
    float x=x0+(noise(vec2(y*1.3,k*7.+f*13.))-.5)*.42+(noise(vec2(y*5.,k*3.+f))-.5)*.13+(noise(vec2(y*17.+uTime*2.,k+f*5.))-.5)*.035;
    float d=abs(p.x-x),fade=smoothstep(0.,.05,ph)*exp(-ph*2.6);
    c+=(mix(uB,vec3(1),.35)*.0065/(d+.0022)+uB*exp(-d*9.)*.55*(.4+m))*fade;
    float bx=x+(p.y-.35-h1(vec2(k,f+3.))*.4)*(h1(vec2(f,k))-.5)*1.7+(noise(vec2(y*9.,k+f*2.))-.5)*.08;
    c+=uB*.0022/(abs(p.x-bx)+.002)*fade*step(.35+h1(vec2(k,f+3.))*.4,p.y)*smoothstep(.95,.5,p.y);}
  return c+dust(p,.12,.26,uB*1.4+.15);}
vec3 fireworks(vec2 p){ // Feuerwerk am Nachthimmel
  vec3 c=uA*.13*(1.3-p.y*.6)+uA*.35*pow(fbm(p*2.5+uTime*.03),3.);
  for(int i=0;i<7;i++){float f=float(i),beat=uTime*.34+f*.143*3.,k=floor(beat),t=fract(beat);
    vec2 o=vec2(.5+(mod(f,2.)*2.-1.)*(.20+.25*h1(vec2(k,f))),.16+.52*h1(vec2(f,k+3.)));vec2 q=p-o;q.y-=t*t*.10;
    float r=length(q),a=atan(q.y,q.x)/(2.*PI);vec3 k1=mix(mix(uB,vec3(1.,.72,.25),step(.5,h1(vec2(k,f+8.)))),pal(h1(vec2(k,f))),.35);
    for(int l=0;l<3;l++){float fl=float(l),cnt=16.+fl*7.,s=floor(a*cnt+fl*.33),R=(1.-exp(-t*4.5))*(.27-.065*fl)*(.75+.35*h1(vec2(s,k+f+fl)));
      float ang=(s+.5-fl*.33)/cnt*2.*PI;vec2 dir=vec2(cos(ang),sin(ang));float along=dot(q,dir),side=abs(dot(q,vec2(-dir.y,dir.x)));
      float tail=smoothstep(R-.10*(1.-t)-.02,R,along)*step(along,R+.004);
      float fade=pow(1.-t,1.5);float spark=.55+.45*sin(uTime*22.*h1(vec2(s,f))+s*9.);
      c+=k1*(tail*.0011/(side*side*22.+side*.12+.0004)*.55+.00022/(dot(q-dir*R,q-dir*R)+.00005)*spark)*fade;}
    c+=k1*exp(-r*9.)*exp(-t*9.)*1.6+k1*exp(-r*4.)*.10*(1.-t);}
  return c+dust(p,-.06,.24,vec3(1.3,.95,.5))*.7;}
vec3 confetti(vec2 p){ // Konfettiregen im Scheinwerferlicht
  vec3 c=uA*.10;for(int i=0;i<4;i++){float f=float(i);vec2 q=p-vec2(.08+f*.28,-.12);float a=atan(q.x,q.y)+.32*sin(uTime*.45+f*1.9);c+=mix(uB,vec3(1),.25)*exp(-a*a*110.)*exp(-length(q)*1.0)*.75*(.6+.8*fbm(p*4.+vec2(0,uTime*.12)));}
  for(int l=0;l<5;l++){float fl=float(l),sc=5.+fl*2.2;vec2 e=vec2(p.x+.03*sin(uTime*.7+fl*2.+p.y*4.)+uTilt.x*.05*(5.-fl)*.4,p.y-uTime*(.17-.018*fl))*sc;e.x+=fl*3.7;vec2 i=floor(e);float r=h1(i+fl*13.);if(r>.62)continue;
    vec2 d=fract(e)-(.3+.4*h2(i+fl*7.));d=rot(r*20.+uTime*(r-.3)*3.)*d;float flip=cos(uTime*(2.+5.*r)+r*30.);d.y/=max(abs(flip),.08);
    float sh=smoothstep(.02,.0,max(abs(d.x)-.13,abs(d.y)-.075));float pick=h1(i+fl*3.+5.);vec3 k=pick<.35?uB:pick<.55?vec3(1):pick<.75?vec3(1.,.68,.18):pal(pick*5.);
    c=mix(c,k*(.22+1.5*pow(abs(flip),5.))*(1.-fl*.10),sh);}
  return c+glitter(p,70.,.16,.6,vec3(1))*.8;}
vec3 hologram(vec2 p){ // Taktiktafel als Hologramm
  vec3 c=uA*.09+uA*.5*exp(-length(p-vec2(.5,.5))*3.);
  float z=.50/max(p.y-.30,.02);vec2 g=vec2((p.x-.5+uTilt.x*.06)*z*2.4,z*2.4+uTime*.22);vec2 w=fwidth(g)*1.1;vec2 l=smoothstep(w+.03,vec2(0),abs(fract(g)-.5));
  c+=uB*max(l.x,l.y)*smoothstep(.36,.75,p.y)*.55;
  vec2 q=p-vec2(.5,.44);q=rot(uTime*.10)*q;float r=length(q),a=atan(q.y,q.x);
  for(int i=0;i<4;i++){float f=float(i),R=.27+f*.075;float seg=step(.25+.15*f,fract(a/(2.*PI)*(3.+f*2.)+uTime*.07*(mod(f,2.)*2.-1.)));c+=uB*(.0016/(abs(r-R)+.0016))*seg*(.8-.14*f);}
  for(int i=0;i<5;i++){float f=float(i),t=uTime*.22+f*.2,k=floor(t),u=fract(t);vec2 A=vec2(.05+.9*h1(vec2(k,f)),.85),B=vec2(.05+.9*h1(vec2(f,k+4.)),.10+.35*h1(vec2(k+2.,f)));
    vec2 e=B-A,m=p-A;float s=clamp(dot(m,e)/dot(e,e),0.,1.);vec2 bow=vec2(-e.y,e.x)*sin(s*PI)*.22*(h1(vec2(f,k))-.5)*2.;float d=length(m-e*s-bow);
    float vis=smoothstep(u*1.5,u*1.5-.02,s)*smoothstep(1.,.7,u);c+=mix(uB,vec3(1),.3)*.0028/(d+.0018)*vis*step(.4,fract(s*16.));c+=vec3(1)*.0006/(dot(m-e*min(u*1.5,1.)-vec2(-e.y,e.x)*sin(min(u*1.5,1.)*PI)*.22*(h1(vec2(f,k))-.5)*2.,m-e*min(u*1.5,1.)-vec2(-e.y,e.x)*sin(min(u*1.5,1.)*PI)*.22*(h1(vec2(f,k))-.5)*2.)+.0003)*smoothstep(1.,.7,u)*.6;}
  c*=.86+.14*sin(p.y*620.);c+=uB*exp(-pow(fract(p.y*.7-uTime*.14)-.5,2.)*900.)*.22;
  return c+dust(p,.06,.16,uB)*.7;}
vec3 aurora(vec2 p){ // Polarlicht
  vec3 c=uA*.10+vec3(.004,.006,.012);
  for(int i=0;i<4;i++){float f=float(i);float x=p.x*1.3+f*.7+uTilt.x*.1*(f+1.);float y=.30+f*.10+.20*(fbm(vec2(x*1.5+uTime*.06*(f+1.),f*9.+uTime*.05))-.5)*2.;
    float d=y-p.y+.20;float curtain=smoothstep(-.02,.03,d)*exp(-max(d,0.)*3.6);float ray=.35+1.1*pow(noise(vec2(x*26.+uTime*.35*(mod(f,2.)*2.-1.),f*4.)),2.);
    vec3 k=mix(uB,pal(.45+f*.13+d*.5),.38);c+=k*curtain*ray*.62+mix(k,vec3(1),.4)*exp(-abs(d)*70.)*ray*.35;}
  return c+dust(p,.03,.24,uB*.8+.4)*.7+glitter(p,95.,.10,.4,vec3(1))*.6;}
vec3 material(vec2 p){if(uStyle==0)return bronze(p);if(uStyle==1)return silver(p);if(uStyle==2)return gold(p);if(uStyle==3)return crystal(p);if(uStyle==4)return fire(p);if(uStyle==5)return storm(p);if(uStyle==6)return fireworks(p);if(uStyle==7)return confetti(p);if(uStyle==8)return hologram(p);return aurora(p);}
float outline(vec2 p){vec2 v[6]=vec2[](vec2(0,0),vec2(.86,0),vec2(1,.14),vec2(1,1.4),vec2(.14,1.4),vec2(0,1.26));
  float d=dot(p-v[0],p-v[0]),s=1.;for(int i=0,j=5;i<6;j=i,i++){vec2 e=v[j]-v[i],w=p-v[i];vec2 b=w-e*clamp(dot(w,e)/dot(e,e),0.,1.);d=min(d,dot(b,b));
    bvec3 c=bvec3(p.y>=v[i].y,p.y<v[j].y,e.x*w.y>e.y*w.x);if(all(c)||all(not(c)))s=-s;}return s*sqrt(d);}
void main(){
  vec2 p=vec2(uv.x*1.24-.12,(1.-uv.y)*1.64-.12);
  float d=outline(p);
  vec3 glow=uStyle==0?vec3(1.,.5,.2):uStyle==1?vec3(.75,.88,1.):uStyle==2?vec3(1.,.72,.25):uStyle==4?vec3(1.,.32,.06):uB;
  vec3 c=vec3(0);float alpha=0.;
  if(d<0.){
    alpha=smoothstep(0.,-.003,d);
    vec2 back=p+uTilt*.035; // Tiefe: Der Hintergrund liegt hinter der Person
    vec3 m=material(back);c=m;
    c*=mix(.10,1.,smoothstep(.06,.36,length((p-vec2(.15,.17))*vec2(1.,.9)))); // Ruhe hinter der Zahl
    c+=glow*exp(-length((p-vec2(.5,.45))*vec2(1.,.85))*4.5)*(uStyle>4?.12:.35);if(uStyle>4)c*=.62+.42*min(c,vec3(1.6));
    vec2 pp=vec2(p.x-uTilt.x*.012,p.y);vec4 man=texture(uPerson,vec2(pp.x,pp.y/1.4));
    float sh=texture(uPerson,vec2(pp.x-.018,(pp.y-.02)/1.4),4.).a;c*=1.-.55*sh;
    float rim=clamp(man.a-min(min(texture(uPerson,vec2(pp.x-.008,pp.y/1.4),1.5).a,texture(uPerson,vec2(pp.x+.008,pp.y/1.4),1.5).a),texture(uPerson,vec2(pp.x,(pp.y-.008)/1.4),1.5).a),0.,1.);
    c=c*(1.-man.a)+man.rgb*man.a*.9*(man.a>.001?1./man.a:0.)+glow*rim*rim*man.a*1.1*(.3+env(p*2.+uTilt*2.+uTime*.15));
    float pan=smoothstep(.72,.93,p.y);vec3 dark=uStyle<3?glow*.035+.008:uA*.10+.006;
    c=mix(c,dark+min(m,vec3(1.4))*(uStyle==4?vec3(.05,.012,.004):vec3(.045)),pan*.965);
    c+=glow*(.0022/(abs(p.y-.93)+.0022))*(.25+.9*exp(-pow((p.x-fract(uTime*.13)*1.6+.3)*5.,2.)));
    float sweep=(p.x+p.y*.42)-(fract(uTime*.11)*3.4-.7+uTilt.x*.5);c+=vec3(1)*(exp(-sweep*sweep*160.)*.20+exp(-pow(sweep-.11,2.)*1600.)*.16)*(1.-pan*.75);
    // Rahmen: abgeschraegtes Metall, innen eine feine Linie
    float b=-d;vec2 e=vec2(.002,0);vec2 nn=normalize(vec2(outline(p+e)-outline(p-e),outline(p+e.yx)-outline(p-e.yx))+1e-5);
    vec3 hi=mix(glow,vec3(1),.35);if(b<.032){float prof=clamp(b/.030,0.,1.);vec2 fn=nn*cos(prof*PI)*1.25;
    vec3 fr=metal(p*1.6,fn+(noise(p*vec2(90.,90.))-.5)*.12,hi*.10,hi*1.05)+glitter(p,130.,.35,.3,vec3(1))*.5;
    c=mix(c,fr,smoothstep(.030,.027,b));}c*=1.-.55*smoothstep(.012,.0,abs(b-.034));
    c+=hi*smoothstep(.0022,.0,abs(b-.043))*(.25+env(nn+p*2.+uTilt*2.+uTime*.2));
  }
  vec3 st=stars(p,4.2,.42,glow,.0)+stars(p+7.,7.5,.32,glow,uStyle==4?.12:.02)*.8;
  float calm=smoothstep(.10,.24,length((p-vec2(.5,.36))*vec2(1.1,.8)))*mix(1.,.12,smoothstep(.86,.95,p.y))*mix(.15,1.,smoothstep(.12,.26,length(p-vec2(.15,.17))));
  float amount=uStyle==0?.35:uStyle==1?.7:uStyle==4||uStyle>4?.45:1.;
  st*=calm*amount*1.5;
  if(d>=0.)st*=smoothstep(.10,.0,d);
  c+=st;
    c=pow(1.-exp(-c*1.55),vec3(.86));
  if(d<0.){vec4 tx=texture(uText,vec2(p.x,p.y/1.4));c=mix(c,tx.rgb/max(tx.a,.001),tx.a);}
  if(d>=0.){float aura=exp(-d*26.)*.55*(.8+.2*sin(uTime*1.3));aura*=smoothstep(.12,.05,d);vec3 o=glow*aura+st;float a=clamp(max(o.r,max(o.g,o.b)),0.,1.);outColor=vec4(min(o,a),a);return;}
  outColor=vec4(c*alpha,alpha);
}
