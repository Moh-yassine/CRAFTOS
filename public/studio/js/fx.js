// Effets de CRAFTOS. Chaque effet lit l'image composée (T) et écrit la couleur c.
// p : avancement 0..1 · t : secondes · a : intensité · R : taille · P : image précédente
export const HEAD = `#version 300 es
precision highp float; in vec2 uv; out vec4 o; uniform sampler2D T,P; uniform vec2 R; uniform float p,t,a; uniform vec2 C,D; uniform vec3 K;
float h1(float n){return fract(sin(n*127.1)*43758.5453);} float h2(vec2 v){return fract(sin(dot(v,vec2(127.1,311.7)))*43758.5453);}
float ns(vec2 v){vec2 i=floor(v),f=fract(v);f=f*f*(3.-2.*f);return mix(mix(h2(i),h2(i+vec2(1,0)),f.x),mix(h2(i+vec2(0,1)),h2(i+vec2(1,1)),f.x),f.y);}
float fbm(vec2 v){float s=0.,k=.5;for(int i=0;i<5;i++){s+=k*ns(v);v=v*2.03+7.1;k*=.5;}return s;}
vec2 mir(vec2 u){return 1.-abs(1.-mod(u,2.));} vec4 tx(vec2 u){return texture(T,mir(u));} float lum(vec3 c){return dot(c,vec3(.299,.587,.114));}
vec3 fire(float x){return clamp(vec3(x*2.6,x*x*1.9,pow(x,5.)*1.6),0.,1.);}
void main(){vec2 u=uv,q=uv-.5;float as=R.x/R.y;vec4 c=tx(u);
`;
export const FX = [
 {id:'shake',name:'Secousse',dur:.5,f:`float k=a*.06*pow(1.-p,1.5);float n=floor(t*30.);vec2 d=(vec2(h1(n),h1(n+9.))-.5)*2.*k;float r=(h1(n+4.)-.5)*k*1.6;q=mat2(cos(r),-sin(r),sin(r),cos(r))*(q*vec2(as,1.))/vec2(as,1.)*(1.-k*.8);c=vec4(0);for(int i=0;i<8;i++)c+=tx(q+.5+d*(.6+float(i)*.1));c/=8.;`},
 {id:'punch',name:'Zoom punch',dur:.45,f:`float k=a*.55*pow(1.-p,3.);c=vec4(0);for(int i=0;i<16;i++){float s=1.-k*(.55+float(i)/16.*.45);c+=tx(q*s+.5);}c/=16.;`},
 {id:'flash',name:'Flash blanc',dur:.3,f:`float k=pow(1.-p,2.)*a;c.rgb=c.rgb*(1.+k*2.)+k*vec3(1.,.97,.9);`},
 {id:'wave',name:'Onde de choc',dur:.8,pt:1,f:`q=uv-C;float r=length(q*vec2(as,1.)),e=pow(p,.6)*1.25,w=.16;float z=smoothstep(w,0.,abs(r-e))*(1.-p)*a;vec2 d=normalize(q+1e-5)*z*.14;c=vec4(tx(u-d*1.15).r,tx(u-d).g,tx(u-d*.8).b,1.);c.rgb+=z*z*vec3(1.,.55,.2)*.55;`},
 {id:'glitch',name:'Glitch RVB',dur:.5,f:`float n=floor(t*18.);float b=floor(u.y*(6.+h1(n)*22.));float s=step(.62,h2(vec2(b,n)))*(h2(vec2(b,n+3.))-.5)*.28*a;float g=.014*a;c=vec4(tx(u+vec2(s+g,0)).r,tx(u+vec2(s,0)).g,tx(u+vec2(s-g,0)).b,1.);if(h2(vec2(floor(u.y*14.),floor(u.x*9.)+n))>.985)c.rgb=1.-c.rgb;`},
 {id:'lava',name:'Lave',dur:2,f:`float n=fbm(u*vec2(as,1.)*4.+vec2(0,-t*.35)+fbm(u*6.+t*.2)*1.4);float l=lum(c.rgb);float v=smoothstep(.09,.0,abs(n-.5))*smoothstep(.75,.15,l);vec3 k=mix(c.rgb*vec3(.55,.3,.3),fire(.45+v*.7),v);k+=fire(l)*.35;c.rgb=mix(c.rgb,k,min(a,1.));`},
 {id:'flames',name:'Flammes',dur:2,f:`vec2 v=u*vec2(as,1.);float n=fbm(vec2(v.x*4.,v.y*2.6-t*2.2)+fbm(v*3.-vec2(0,t*1.6)));float m=smoothstep(.0,.75,n*1.35-u.y*(1.75-a*.6));c.rgb=c.rgb*(1.-m*.6)+fire(m*1.05)*step(.001,m);c.rgb+=vec3(.35,.09,.0)*(1.-u.y)*.5*a;`},
 {id:'bolt',name:'Éclairs',dur:.7,f:`float n=floor(t*14.);float g=0.;for(int i=0;i<3;i++){float s=h1(n+float(i)*7.);float x=.5+(s-.5)*.9+(fbm(vec2(u.y*5.+s*40.,n))-.5)*.55+(fbm(vec2(u.y*22.,n+s))-.5)*.09;float d=abs(u.x-x)*as;g+=(.0035/(d+.0012)+.02/(d+.05))*step(.35,h1(n+float(i)*3.));}c.rgb=c.rgb*(.75+.5*step(.7,h1(n)))+g*vec3(.55,.75,1.)*a*.75;`},
 {id:'embers',name:'Braises',dur:3,f:`float g=0.;for(int j=0;j<4;j++){float s=9.+float(j)*6.;vec2 v=u*vec2(as,1.)*s+vec2(sin(t*.8+u.y*5.+float(j))*.6,-t*(2.2+float(j)*.8));vec2 i=floor(v),f=fract(v)-.5;float r=h2(i+float(j)*17.);f+=(vec2(h2(i+3.),h2(i+5.))-.5)*.6;g+=step(.86,r)*smoothstep(.13,.0,length(f*vec2(1.,.6)))*(.6+.4*sin(t*20.+r*90.));}c.rgb+=g*vec3(1.,.42,.08)*1.5*a;`},
 {id:'echo',name:'Écho fantôme',dur:1.5,prev:1,f:`vec4 b=texture(P,(uv-.5)*.985+.5);c.rgb=mix(c.rgb,max(c.rgb,b.rgb*vec3(1.,.93,.88)),min(.93*a,.96));`},
 {id:'neon',name:'Contours néon',dur:1.5,f:`vec2 e=1.6/R*max(1.,R.y/540.);float x=lum(tx(u+vec2(e.x,0)).rgb)-lum(tx(u-vec2(e.x,0)).rgb),y=lum(tx(u+vec2(0,e.y)).rgb)-lum(tx(u-vec2(0,e.y)).rgb);float g=smoothstep(.04,.3,length(vec2(x,y)));vec3 k=.5+.5*cos(6.28*(u.x+u.y*.5+t*.4)+vec3(0,2.1,4.2));c.rgb=mix(c.rgb,c.rgb*.12+k*g*1.7,min(a,1.));`},
 {id:'strobe',name:'Négatif strobe',dur:.6,f:`if(mod(floor(t*12.),2.)<1.)c.rgb=mix(c.rgb,1.-c.rgb,min(a,1.));`},
 {id:'thermal',name:'Thermique',dur:1.5,f:`float l=lum(c.rgb);vec3 k=mix(vec3(.05,.0,.3),vec3(.8,.0,.55),smoothstep(0.,.35,l));k=mix(k,vec3(1.,.45,.0),smoothstep(.3,.6,l));k=mix(k,vec3(1.,1.,.65),smoothstep(.6,1.,l));c.rgb=mix(c.rgb,k,min(a,1.));`},
 {id:'comic',name:'BD tramée',dur:1.5,f:`float s=R.y/90.;vec2 g=mat2(.707,-.707,.707,.707)*(u*R)/s;float l=lum(c.rgb);float d=length(fract(g)-.5);float k=smoothstep(.02,-.06,d-(1.-l)*.62);vec3 b=floor(c.rgb*4.+.5)/4.;c.rgb=mix(c.rgb,mix(b*1.25+.05,vec3(.06,.03,.09),k*.85),min(a,1.));`},
 {id:'vhs',name:'VHS',dur:2,f:`float w=(ns(vec2(u.y*90.,t*9.))-.5)*.008*a;float b=smoothstep(.05,.0,abs(u.y-fract(-t*.23)))*.05*a;vec2 v=u+vec2(w+b*ns(vec2(t*40.,u.y*200.)),0);c=vec4(tx(v+vec2(.006*a,0)).r,tx(v).g,tx(v-vec2(.006*a,0)).b,1.);c.rgb*=1.-.18*a*sin(u.y*R.y*1.6);c.rgb+=(h2(u*R+t)-.5)*.16*a;c.rgb=mix(vec3(lum(c.rgb)),c.rgb,.8);`},
 {id:'kaleido',name:'Kaléidoscope',dur:1.5,f:`vec2 v=q*vec2(as,1.);float r=length(v),g=atan(v.y,v.x)+t*.3;float n=6.2832/8.;g=abs(mod(g,n)-n*.5);c=mix(c,tx(vec2(cos(g),sin(g))*r/vec2(as,1.)+.5),min(a,1.));`},
 {id:'mirror',name:'Miroir',dur:1.5,f:`u.x=u.x>.5?1.-u.x:u.x;c=tx(u+vec2(.12*a*sin(t*.7),0));`},
 {id:'twist',name:'Vortex',dur:.8,f:`vec2 v=q*vec2(as,1.);float r=length(v);float g=sin(p*3.1416)*a*7.*smoothstep(.9,0.,r);v=mat2(cos(g),-sin(g),sin(g),cos(g))*v;c=tx(v/vec2(as,1.)+.5);`},
 {id:'pixel',name:'Pixels',dur:.6,f:`float s=mix(1.,R.y/14.,sin(p*3.1416)*min(a,1.5));vec2 v=(floor(u*R/s)+.5)*s/R;c=tx(v);`},
 {id:'glow',name:'Lueur',dur:2,f:`vec3 g=vec3(0);for(int i=0;i<40;i++){float k=float(i),r=sqrt(k+.5)/6.3*.075,z=k*2.39996;vec3 s=tx(u+vec2(cos(z)/as,sin(z))*r).rgb;g+=s*smoothstep(.45,1.,lum(s));}c.rgb=1.-(1.-c.rgb)*(1.-min(g/40.*1.7*a,1.));`},
 {id:'whip',name:'Balayage',dur:.35,f:`float k=sin(p*3.1416)*.55*a;vec4 s=vec4(0);for(int i=0;i<20;i++)s+=tx(u+vec2((float(i)/20.-.5)*k+(p-.5)*k,0));c=s/20.;`},
 {id:'bars',name:'Bandes cinéma',dur:3,f:`float k=.12*min(a,1.6)*smoothstep(0.,.12,p);if(u.y<k||u.y>1.-k)c.rgb=vec3(0);`},
 {id:'arc',name:'Arc électrique',dur:1.2,pt:2,col:'#5eead4',f:`vec2 v=u*vec2(as,1.),A=C*vec2(as,1.),B=D*vec2(as,1.),ab=B-A;float L=max(length(ab),.01),s=clamp(dot(v-A,ab)/(L*L),0.,1.);vec2 nn=vec2(-ab.y,ab.x)/L;float n=floor(t*22.),g=0.,w=sin(s*3.1416);for(int i=0;i<4;i++){float k=float(i)*13.+n;float f=(fbm(vec2(s*5.+k*7.3,k))-.5)*.75+(ns(vec2(s*34.+k*3.,k))-.5)*.13;float d=length(v-A-ab*s-nn*f*w*L*.55);g+=(.0022/(d+.0012)+.012/(d+.03))*(i==0?1.:.45);}float h=.02/(distance(v,A)+.02)+.012/(distance(v,B)+.02);float e=smoothstep(0.,.08,p)*smoothstep(1.,.85,p);c.rgb+=(K*g+vec3(1)*smoothstep(1.,2.6,g)+K*h)*a*e*(.75+.25*h1(n));`},
 {id:'aura',name:'Aura d’énergie',dur:2.5,pt:1,col:'#5aa9ff',f:`vec2 v=(u-C)*vec2(as,1.);float r=length(v*vec2(1.15,.85)),g=atan(v.y,v.x),z=0.;for(int i=0;i<3;i++){float k=float(i);float R0=.2+k*.035+.035*(fbm(vec2(cos(g),sin(g))*2.2+t*1.3+k*4.)-.5)*2.;z+=.0035/(abs(r-R0)+.003)*(1.-k*.25);}float m=smoothstep(.18,.24,r)*smoothstep(.55,.2,r)*fbm(vec2(cos(g),sin(g))*3.+vec2(0,-t*1.8)+r*5.);float e=smoothstep(0.,.1,p)*smoothstep(1.,.9,p);c.rgb+=(K*(z+m*1.3)+vec3(1)*z*z*.12)*a*e;`},
 {id:'wind',name:'Tourbillon d’air',dur:2.5,pt:2,col:'#bfeaff',f:`vec2 v=(u-C)*vec2(as,1.),ab=(D-C)*vec2(as,1.);float L=max(length(ab),.05);vec2 d=ab/L;float s=dot(v,d)/L,n=dot(v,vec2(-d.y,d.x))/L,g=0.;float w=.05+max(s,0.)*.34;for(int i=0;i<9;i++){float k=float(i);float h=sin(s*(8.+k*.4)-t*9.+k*1.4)*w*(.5+.5*h1(k));float q0=fract(t*(.8+h1(k+3.)*.5)+k*.21);g+=.0028/(abs(n-h)+.0022)*smoothstep(.42,0.,abs(s-q0*1.25));}float m=smoothstep(w*1.25,0.,abs(n))*fbm(vec2(s*5.-t*3.2,n*7.+t));float e=smoothstep(-.02,.06,s)*smoothstep(1.35,.6,s)*smoothstep(0.,.1,p)*smoothstep(1.,.88,p);c.rgb+=(K*(g*.8+m*.75)+vec3(1)*g*g*.05)*e*a;`},
 {id:'rays',name:'Rayons de lumière',dur:2.8,pt:1,col:'#ffe0a0',f:`vec3 g=vec3(0);vec2 d=(C-u)/36.,z=u;float w=1.;for(int i=0;i<36;i++){z+=d;vec3 s=texture(T,mir(z)).rgb;g+=s*smoothstep(.35,.95,lum(s))*w;w*=.955;}vec2 v=(u-C)*vec2(as,1.);float r=length(v),k=ns(vec2(atan(v.y,v.x)*7.+t*.25,t*.2))*ns(vec2(atan(v.y,v.x)*17.-t*.3,3.));float e=smoothstep(0.,.12,p)*smoothstep(1.,.88,p);vec3 x=g/36.*2.6*K+K*k*.75/(1.+r*2.4)+K*.02/(r+.03)+K*.0035/(abs(v.y)+.004)*smoothstep(.8,0.,abs(v.x));c.rgb=1.-(1.-c.rgb)*exp(-x*a*e);`},
 {id:'burn',name:'Brûlure pellicule',dur:.9,col:'#ff7a1a',f:`float e=sin(p*3.1416);float n=fbm(u*vec2(as,1.)*2.2+vec2(p*2.5,t*.4));float x=e*smoothstep(.55,1.15,n+smoothstep(.6,.0,abs(u.x-(p*1.4-.2)))*.55);c.rgb=1.-(1.-c.rgb)*(1.-min(vec3(1.,.9,.7)*pow(x,5.)*.8+K*x*.8,1.)*min(a,1.));`},
 {id:'halo',name:'Halo nocturne',dur:2,col:'#34d399',f:`vec3 g=vec3(0);for(int i=0;i<32;i++){float k=float(i),r=sqrt(k+.5)/5.7*.11,z=k*2.39996;vec3 s=tx(u+vec2(cos(z)/as,sin(z))*r).rgb;g+=smoothstep(.5,1.,lum(s));}float v=smoothstep(.2,.85,length(q*vec2(as,1.)));c.rgb=1.-(1.-c.rgb)*(1.-clamp((g/32.*K*1.8+K*v*.13)*a,0.,1.));`},
 {id:'film',name:'Grain 35 mm',dur:4,f:`vec2 g=u*R/max(1.,R.y/900.);vec2 z=vec2(fract(t*7.3)*91.,fract(t*3.1)*57.);float n=(h2(floor(u*R)+z)*.5+h2(floor(g*.75)+z)*.3+h2(floor(g*.75+.5)+z.yx)*.2)-.5;float l=lum(c.rgb);c.rgb+=n*.34*a*(1.-abs(l-.45));c.rgb*=1.+.018*a*(h1(floor(t*18.))-.5);float s=step(.9965,h2(vec2(floor(u.x*R.x/2.),floor(t*9.))))*step(.6,ns(vec2(u.y*7.,floor(t*9.))));c.rgb+=s*.1*a;`},
 {id:'black',name:'Fondu noir',dur:.6,f:`c.rgb*=1.-smoothstep(0.,1.,p)*min(a,1.);`},
];
export const CLIP_VS = `#version 300 es
in vec2 v; out vec2 uv; uniform vec2 C,H,S; uniform float r; uniform vec4 U;
void main(){vec2 q=v*H;q=mat2(cos(r),sin(r),-sin(r),cos(r))*q+C;gl_Position=vec4(q.x/S.x*2.,-q.y/S.y*2.,0,1);uv=U.xy+(v*.5+.5)*U.zw;}`;
export const CLIP_FS = `#version 300 es
precision highp float; in vec2 uv; out vec4 o; uniform sampler2D T,M; uniform vec2 px; uniform float op,mk,seed,tint0; uniform float A[12]; uniform vec4 K; uniform vec3 tintc; uniform float pm;
float l(vec3 c){return dot(c,vec3(.299,.587,.114));} float h(vec2 v){return fract(sin(dot(v,vec2(12.98,78.23)))*43758.5);}
void main(){vec4 s=texture(T,uv);vec3 c=s.rgb;float al=s.a;if(pm>.5&&al>0.)c/=al;if(mk>2.5){float m=texture(M,uv).r;m=clamp((m-.02)/.96,0.,1.);c=min(c/max(m,.02),1.);al*=m;}
 if(A[9]>.01){vec3 g=vec3(0);float w=0.;for(int x=-3;x<=3;x++)for(int y=-3;y<=3;y++){vec3 n=texture(T,uv+vec2(x,y)*px*1.8).rgb;vec3 d=n-c;float k=exp(-dot(d,d)*70.);g+=n*k;w+=k;}c=mix(c,g/w,A[9]);}
 if(A[7]>.01){vec3 b=(texture(T,uv+vec2(px.x,0)).rgb+texture(T,uv-vec2(px.x,0)).rgb+texture(T,uv+vec2(0,px.y)).rgb+texture(T,uv-vec2(0,px.y)).rgb)*.25;c+=(c-b)*A[7]*2.2;}
 if(K.w>.0){vec2 a=vec2(-.169*c.r-.331*c.g+.5*c.b,.5*c.r-.419*c.g-.081*c.b),b=vec2(-.169*K.r-.331*K.g+.5*K.b,.5*K.r-.419*K.g-.081*K.b);al*=smoothstep(K.w*.45,K.w*.45+.09,distance(a,b));if(K.g>K.r&&K.g>K.b)c.g=min(c.g,max(c.r,c.b)*1.05);}
 c*=exp2(A[0]*1.6);float y=l(c);c+=A[3]*.35*(1.-smoothstep(0.,.6,y))*(.25+y);c+=A[2]*.35*smoothstep(.4,1.,y);
 c=(c-.5)*(1.+A[1])+.5;y=l(c);c=mix(vec3(y),c,1.+A[4]);c+=vec3(.16,.03,-.16)*A[5]*(.3+y);c+=vec3(.07,-.09,.07)*A[6];
 c=mix(c,vec3(.09,.08,.1)+c*.82,A[11]);vec2 q=uv-.5;c*=1.-A[8]*smoothstep(.25,.75,length(q))*1.1;c+=(h(uv*913.+seed)-.5)*A[10]*.3;
 if(mk>.5&&mk<2.5){float m=smoothstep(.35,.7,texture(M,uv).r);al*=mk>1.5?1.-m:m;} c=mix(c,tintc*(l(c)*.8+.35),tint0);
 al*=op;o=vec4(clamp(c,0.,1.)*al,al);}`;
export const ADJ = [['exposition','Exposition'],['contraste','Contraste'],['hautes','Hautes lumières'],['ombres','Ombres'],['saturation','Saturation'],['temp','Température'],['teinte','Teinte'],['nettete','Netteté',0],['vignette','Vignette',0],['lissage','Lissage peau',0],['grain','Grain',0],['mat','Noirs mats',0]];
export const LOOKS = [
 ['Brut',{}],['Éruption',{contraste:.3,saturation:.25,temp:.7,ombres:-.2,vignette:.4}],['Bitume',{contraste:.35,saturation:-.55,temp:-.25,nettete:.4,vignette:.35}],['Nuit bleue',{exposition:-.15,contraste:.25,temp:-.8,teinte:.15,saturation:.1,vignette:.4}],
 ['Noir et blanc',{saturation:-1,contraste:.4,grain:.35,vignette:.3}],['Pellicule',{mat:.7,grain:.45,temp:.25,saturation:-.12,contraste:.12}],['Rose fluo',{teinte:1,saturation:.35,contraste:.2,temp:-.1}],['Net et vif',{nettete:.6,saturation:.3,contraste:.18,hautes:-.15,ombres:.2}]];
