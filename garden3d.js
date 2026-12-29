/* สวน 3 มิติของโหมดอ่านในสวน โหลดเฉพาะเครื่องที่เปิดใช้ ต้องโหลด vendor/three ก่อน */
(()=>{
/* สัตว์ 9 ตัว: ปั้นจากรูปทรงเรียบที่หลอมเข้าหากัน แล้วแปลงเป็นผิวโมเดลตอนเปิดหน้า ไม่มีไฟล์โมเดลให้โหลด */
const PETS=[['cat-orange','แมวส้ม'],['cat-grey','แมวลายเทา'],['cat-black','แมวดำ'],['cat-siam','แมววิเชียรมาศ'],['dog-shiba','หมาชิบะ'],['dog-husky','หมาฮัสกี้'],['dog-golden','หมาโกลเด้น'],['rabbit-white','กระต่ายขาว'],['rabbit-brown','กระต่ายน้ำตาล']];
const Pet=(()=>{
  const {hypot,min,max,sin,cos,abs,PI}=Math,cl=(x,a=0,b=1)=>min(b,max(a,x)),ss=(a,b,x)=>{x=cl((x-a)/(b-a));return x*x*(3-2*x)};
  /* e = ทรงรี [x,y,z, rx,ry,rz], c = แท่งปลายมน [จุดเริ่ม, จุดจบ, รัศมีสองปลาย, ความแบน] */
  const dist=(s,x,y,z)=>{
    if(s.t==='e'){const[a,b,c,r,q,w]=s.v,X=x-a,Y=y-b,Z=z-c,k=hypot(X/r,Y/q,Z/w),j=hypot(X/r/r,Y/q/q,Z/w/w);return j<1e-6?-min(r,q,w):k*(k-1)/j}
    const[a,b,c,d,e,f,r,q,w=1]=s.v,X=x-a,Y=y-b,Z=(z-c)/w,dx=d-a,dy=e-b,dz=(f-c)/w,h=cl((X*dx+Y*dy+Z*dz)/(dx*dx+dy*dy+dz*dz));
    return (hypot(X-dx*h,Y-dy*h,Z-dz*h)-(r+(q-r)*h))*(w<1?.6+.4*w:1)};
  const field=(S,x,y,z)=>{let d=9;for(const s of S){const e=dist(s,x,y,z),k=s.k,h=max(k-abs(d-e),0)/k;d=min(d,e)-h*h*k*.25}return d};
  const E=(k,...v)=>({t:'e',k,v}),C=(k,...v)=>({t:'c',k,v}),two=f=>[f(-1),f(1)];

  /* surface nets */
  function mesh(S,box,n,col){
    const[x0,y0,z0,x1,y1,z1]=box,nx=Math.ceil((x1-x0)/n)+1,ny=Math.ceil((y1-y0)/n)+1,nz=Math.ceil((z1-z0)/n)+1,V=new Float32Array(nx*ny*nz),id=new Int32Array(nx*ny*nz).fill(-1),P=[],N=[],K=[],I=[],at=(i,j,k)=>i+nx*(j+ny*k);
    for(let k=0;k<nz;k++)for(let j=0;j<ny;j++)for(let i=0;i<nx;i++)V[at(i,j,k)]=field(S,x0+i*n,y0+j*n,z0+k*n);
    const c=new THREE.Color();
    for(let k=0;k<nz-1;k++)for(let j=0;j<ny-1;j++)for(let i=0;i<nx-1;i++){
      let m=0,sx=0,sy=0,sz=0;const g=(a,b,d)=>V[at(i+a,j+b,k+d)];
      for(let a=0;a<8;a++)for(const b of[1,2,4])if(!(a&b)){const o=a|b,u=g(a&1,a>>1&1,a>>2),w=g(o&1,o>>1&1,o>>2);if(u<0!==w<0){const t=u/(u-w);sx+=(a&1)+(b===1?t:0);sy+=(a>>1&1)+(b===2?t:0);sz+=(a>>2)+(b===4?t:0);m++}}
      if(!m)continue;
      let x=x0+(i+sx/m)*n,y=y0+(j+sy/m)*n,z=z0+(k+sz/m)*n;const e=.004,gx=field(S,x+e,y,z)-field(S,x-e,y,z),gy=field(S,x,y+e,z)-field(S,x,y-e,z),gz=field(S,x,y,z+e)-field(S,x,y,z-e),l=hypot(gx,gy,gz)||1;
      id[at(i,j,k)]=P.length/3;P.push(x,y,z);N.push(gx/l,gy/l,gz/l);c.set(col(x,y,z,gx/l,gy/l,gz/l));K.push(c.r,c.g,c.b);
    }
    const q=(a,b,c,d,f)=>f?I.push(a,b,c,a,c,d):I.push(a,c,b,a,d,c);
    for(let k=1;k<nz-1;k++)for(let j=1;j<ny-1;j++)for(let i=1;i<nx-1;i++){const s=V[at(i,j,k)]<0;
      if(s!==V[at(i+1,j,k)]<0)q(id[at(i,j-1,k-1)],id[at(i,j,k-1)],id[at(i,j,k)],id[at(i,j-1,k)],s);
      if(s!==V[at(i,j+1,k)]<0)q(id[at(i-1,j,k-1)],id[at(i-1,j,k)],id[at(i,j,k)],id[at(i,j,k-1)],s);
      if(s!==V[at(i,j,k+1)]<0)q(id[at(i-1,j-1,k)],id[at(i,j-1,k)],id[at(i,j,k)],id[at(i-1,j,k)],s)}
    const G=new THREE.BufferGeometry();G.setAttribute('position',new THREE.Float32BufferAttribute(P,3));G.setAttribute('normal',new THREE.Float32BufferAttribute(N,3));G.setAttribute('color',new THREE.Float32BufferAttribute(K,3));G.setIndex(I);return G}

  const mixc=(a,b,t)=>{const A=parseInt(a.slice(1),16),B=parseInt(b.slice(1),16),f=s=>{const x=A>>s&255,y=B>>s&255;return Math.round(x+(y-x)*t)<<s};return f(16)|f(8)|f(0)};
  const LOOK={
    'cat-orange':{b:'#f2983f',w:'#fff4e2',d:'#cf6a1e',st:1,e:'#7fa63a'},'cat-grey':{b:'#a7a9ad',w:'#f3f2ee',d:'#5d6168',st:1,e:'#8fae4a'},
    'cat-black':{b:'#34333a',w:'#3f3e46',d:'#28272d',e:'#e8b63a'},'cat-siam':{b:'#f3e6d0',w:'#fbf4e6',d:'#5b4034',pt:1,e:'#4e9be0'},
    'dog-shiba':{b:'#e8954a',w:'#fff6e8',d:'#d07c33',e:'#3a2418'},'dog-husky':{b:'#6d7683',w:'#fbfbfa',d:'#4c535e',e:'#6db7ea'},
    'dog-golden':{b:'#e6b364',w:'#f6d79b',d:'#cc9143',e:'#3a2418'},'rabbit-white':{b:'#fbf8f4',w:'#ffffff',d:'#efe6df',e:'#4a2a30'},'rabbit-brown':{b:'#b98a62',w:'#f0dcc4',d:'#97694a',e:'#33211a'}};

  function make(id){
    const[kind,breed]=id.split('-'),L=LOOK[id],cat=kind==='cat',dog=kind==='dog',rab=kind==='rabbit',gold=breed==='golden',husk=breed==='husky',shi=breed==='shiba';
    /* ตัว นั่งหันหน้ามา */
    const body=[E(.1,0,.27,-.06,rab?.25:.225,rab?.27:.28,.235),E(.12,0,.42,.03,.165,.18,.16),...two(s=>E(.08,s*.175,.13,.02,.115,.135,.17)),...two(s=>C(.05,s*.088,.33,.13,s*.092,.06,.2,.066,.056)),...two(s=>E(.035,s*.094,.04,.245,.066,.044,.083)),...two(s=>E(.04,s*.2,.036,.17,.066,.042,.1))];
    if(rab)body.push(E(.04,0,.15,-.3,.085,.085,.08));
    const w=ss,bc=(x,y,z,a,b,c)=>{
      if(L.pt)return mixc(L.b,L.d,max(ss(.13,.05,y)*ss(.05,.14,z),0)*.95);
      let t=0,k=0;if(cat||dog||breed==='brown'){t=ss(.16,.05,abs(x))*ss(.05,.12,z)*ss(.14,.24,y);t=max(t,ss(.11,.075,y)*ss(.06,.13,z))}
      if(gold)t*=.8;if(L.st)k=ss(.25,.7,sin(y*46+abs(x)*9))*(1-t)*ss(.12,-.02,z)*.75;
      return t>k?mixc(L.b,L.w,t):mixc(L.b,L.d,k)};
    /* หัว จุดหมุนอยู่ที่คอ */
    const hy=.17,head=[E(.08,0,hy,.02,rab?.2:cat?.245:.232,rab?.195:.2,rab?.2:.2)];
    if(cat)head.push(...two(s=>E(.06,s*.12,hy-.065,.08,.11,.085,.1)),...two(s=>E(.03,s*.038,hy-.07,.19,.05,.038,.04)),E(.03,0,hy-.105,.17,.045,.032,.045),...two(s=>C(.045,s*.148,hy+.12,0,s*.196,hy+.285,-.01,.082,.016,.5)));
    if(dog)head.push(...two(s=>E(.07,s*.13,hy-.055,.05,husk||shi?.125:.1,.105,.12)),E(.07,0,hy-.055,.17,.088,.072,gold?.13:.115),E(.03,0,hy-.1,.17,.06,.034,.085));
    if(dog&&!gold)head.push(...two(s=>C(.04,s*.135,hy+.13,-.01,s*.175,hy+.275,.0,.072,.02,.5)));
    if(gold)head.push(...two(s=>C(.035,s*.2,hy+.1,-.01,s*.262,hy-.1,.02,.052,.082,.5)));
    if(rab)head.push(...two(s=>E(.06,s*.095,hy-.06,.08,.1,.08,.1)),...two(s=>E(.03,s*.034,hy-.05,.185,.044,.036,.036)),...two(s=>C(.035,s*.07,hy+.14,-.03,s*.115,hy+.5,-.07,.05,.046,.5)));
    const ear=(x,y)=>rab?y>hy+.2:gold?abs(x)>.2:y>hy+.17,front=c=>ss(.35,.75,c);
    const hc=(x,y,z,a,b,c)=>{const Y=y-hy,X=abs(x);
      if(ear(x,y)&&!gold){const ex=rab?.07+(Y-.14)*.125:cat?.148+(Y-.12)*.29:.135+(Y-.13)*.27,ew=rab?.034:.05*cl((.27-Y)/.12);const inn=front(c)*ss(ew,ew*.6,abs(X-ex));
        return mixc(L.pt?L.d:husk?L.d:L.b,L.pt?'#7a5648':breed==='black'?'#5b4a55':dog?'#f4d9c6':'#f5b3ad',inn*.95)}
      if(gold)return X>.205?mixc(L.b,L.d,.55):mixc(L.b,L.w,ss(.05,-.06,Y)*ss(.05,.14,z)*.8);
      if(L.pt)return mixc(L.b,L.d,ss(.17,.05,hypot(x*.95,(Y+.05)*1.05))*ss(.08,.16,z)*.92);
      if(breed==='black')return L.b;if(breed==='white')return L.w;
      let t=0;const f=ss(.0,.1,z);
      if(cat)t=ss(-.015,-.05,Y-ss(.05,0,X)*.055)*ss(.15,.1,X)*f;
      if(shi)t=max(ss(-.0,-.05,Y)*ss(.03,.1,z),ss(.034,.018,hypot(X-.078,(Y-.092)*1.3))*f);
      if(husk)t=max(ss(.03,-.02,Y),ss(.045,.025,abs(X-.075))*ss(.14,.1,Y))*f*(1-ss(.03,.01,X)*ss(.0,.05,Y));
      if(rab)t=ss(-.02,-.07,Y)*f;
      let k=0;if(L.st)k=max(ss(.3,.7,cos(x*58))*ss(.075,.11,Y)*ss(.12,.09,X),ss(.35,.75,sin(Y*62+1))*ss(.16,.19,X)*ss(.09,.05,Y))*(1-t)*.85;
      return k>t?mixc(L.b,L.d,k):mixc(L.b,L.w,t)};
    /* หาง จุดหมุนอยู่ที่โคน */
    let tail=[],tc=L.b;const chain=(p,r)=>p.slice(1).map((q,i)=>C(.03,...p[i],...q,r[i],r[i+1]));
    if(cat)tail=chain([[0,0,0],[.14,-.02,-.04],[.25,.03,.03],[.3,.13,.06],[.29,.24,.03],[.33,.32,.02]],[.045,.043,.042,.041,.04,.034]);
    if(shi||husk)tail=chain([[0,0,0],[.09,.12,-.05],[.17,.23,-.03],[.24,.27,.03],[.27,.2,.08]],[.05,.07,.075,.066,.03]);
    if(gold)tail=chain([[0,0,0],[.16,.02,-.06],[.3,.09,-.02],[.4,.2,.03]],[.045,.06,.07,.025]);
    const tco=(x,y,z)=>L.st?mixc(L.b,L.d,ss(.2,.6,sin(hypot(x,y)*62))*.8):L.pt?L.d:(shi||husk)?mixc(L.b,L.w,ss(.17,.25,x)):gold?mixc(L.b,L.w,.35):L.b;

    const mat=Pet.mat,root=new THREE.Group(),bod=new THREE.Group(),hd=new THREE.Group(),tl=new THREE.Group();root.add(bod);bod.add(hd,tl);
    const add=(g,p,m=mat,sh=1)=>{const o=new THREE.Mesh(g,m);o.castShadow=!!sh;o.receiveShadow=!!sh;p.add(o);return o};
    const R=.0165;add(mesh(body,[-.34,-.06,-.44,.34,.68,.4],R,bc),bod);hd.position.set(0,.52,.05);
    add(mesh(head,[-.38,-.08,-.27,.38,rab?.76:.52,.38],R*.9,hc),hd);
    if(tail.length){tl.position.set(0,.09,-.22);add(mesh(tail,[-.1,-.12,-.18,.52,.42,.2],R,tco),tl)}
    /* หน้า */
    const front1=(x,y)=>{let z=.5;for(let i=0;i<60;i++){const d=field(head,x,y,z);if(d<.0008)break;z-=d*.8}return z};
    const ex=rab?.108:cat?.1:.086,ey=hy+(rab?.018:cat?.0:.018),ez=front1(ex,ey),er=cat?.043:rab?.036:.033,ball=new THREE.SphereGeometry(1,20,14),M=(c,b)=>b?new THREE.MeshBasicMaterial({color:c}):new THREE.MeshLambertMaterial({color:c});
    const eyes=[-1,1].map(s=>{const g=new THREE.Group();g.position.set(s*ex,ey,ez-.008);g.rotation.y=s*(rab?.55:.32);hd.add(g);const col=cat||husk;
      const a=add(ball,g,M(col?L.e:'#1b1412'),0);a.scale.set(er,er*1.12,.02);
      if(col){const p=add(ball,g,M('#120d10'),0);p.scale.set(er*(cat?.66:.6),er*(cat?.92:.66),.02);p.position.z=.004}
      const h=add(ball,g,M('#ffffff',1),0);h.scale.setScalar(er*.27);h.position.set(er*.28,er*.4,.02);const i=add(ball,g,M('#ffffff',1),0);i.scale.setScalar(er*.13);i.position.set(-er*.3,-er*.32,.02);return g});
    const ny=hy-(cat?.043:rab?.026:.03),n=add(ball,hd,M(dog||breed==='black'||L.pt?'#231a1a':'#e88a86'),0);n.scale.set(dog?.03:.017,dog?.021:.012,dog?.018:.01);n.position.set(0,ny,front1(0,ny)+.001);
    const lip=M(breed==='black'?'#17151a':L.pt?'#2a1b16':'#6b4238'),my=ny-(dog?.034:.02);
    for(const s of[-1,1]){const pts=[0,.33,.66,1].map(t=>{const x=s*t*(dog?.045:.034),y=my-sin(t*PI*.9)*.015-(dog?.008:0);return new THREE.Vector3(x,y,front1(x,y)+.001)});add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts),8,.0036,5),hd,lip,0)}
    if(!dog)for(const s of[-1,1])for(const j of[0,1,2]){const y=ny-.012-j*.014,a=new THREE.Vector3(s*.075,y,front1(s*.075,y)),b=new THREE.Vector3(s*.25,y+.022-j*.022,.13);add(new THREE.TubeGeometry(new THREE.LineCurve3(a,b),1,.0014,3),hd,M(breed==='black'?'#b9b5c0':'#fffaf2',1),0)}
    if(cat||rab||shi){for(const s of[-1,1]){const x=s*(ex+.035),y=ey-.062,b=add(new THREE.CircleGeometry(.024,16),hd,new THREE.MeshBasicMaterial({color:'#ff8d86',transparent:true,opacity:breed==='black'?.18:.32,depthWrite:false}),0);b.position.set(x,y,front1(x,y)+.004);b.rotation.y=s*.55;b.scale.y=.65}}
    root.userData={id,bod,hd,tl,eyes,rab};return root}

  const fur=()=>{const m=new THREE.MeshLambertMaterial({vertexColors:true});
    m.onBeforeCompile=s=>{s.uniforms.uRim=Pet.rim;s.fragmentShader='uniform vec3 uRim;\n'+s.fragmentShader.replace('#include <opaque_fragment>','float rim=pow(1.-clamp(dot(normalize(normal),normalize(vViewPosition)),0.,1.),2.6);outgoingLight+=uRim*rim*(.25+.75*diffuseColor.rgb);\n#include <opaque_fragment>')};return m};
  return{rim:{value:new THREE.Color('#ffffff')},init(){this.mat=fur()},cache:{},get(id){return this.cache[id]||(this.cache[id]=make(id))}}
})();
/* สวน: ท้องฟ้า เนินหญ้า ต้นไม้ 6 พันธุ์ที่โตตามค่า 0 ถึง 1 และของรอบต้น */
const SPECIES=[
 {n:'แอปเปิล',dot:'#e5534b',leaf:['#4f8f35','#6cab43','#3b7a2e'],fl:'#ffffff',fr:0,fruit:'#d93a34'},
 {n:'ซากุระ',dot:'#f7b6cd',leaf:['#7fa64a','#95b85a','#6b9440'],fl:'#ff9cc0',fl2:'#ffd9e6',fr:1},
 {n:'เมเปิล',dot:'#f2a24a',leaf:['#7da540','#98b648','#668f38'],fl:'#f06a26',fl2:'#ffb636',fr:1},
 {n:'ดอกแก้ว',dot:'#c3dc74',leaf:['#3f8038','#579a45','#2f6c30'],fl:'#ffffff',fl2:'#fffbe6',fr:.3},
 {n:'ส้ม',dot:'#ff9a2e',leaf:['#478a35','#62a540','#35742c'],fl:'#ffffff',fr:0,fruit:'#ff8f1f'},
 {n:'ศรีตรัง',dot:'#c3aef2',leaf:['#7aa552','#8fb862','#669247'],fl:'#a98af0',fl2:'#d3c2ff',fr:.95}];
const SKY={
 day:{n:'กลางวัน',top:'#2f79cf',mid:'#74b4ec',low:'#dcefff',fog:'#c4e0f2',sun:'#fff1d6',si:2.7,hs:'#e2efff',hg:'#a3b083',hi:2.1,az:.75,el:.95,st:0,gl:'#fff6d8',rim:'#e9f3ff',lamp:0,cl:'#ffffff'},
 eve:{n:'เย็น',top:'#4a4f94',mid:'#d9799a',low:'#ffd0a0',fog:'#f0b79c',sun:'#ffb27a',si:2.5,hs:'#e3b3d0',hg:'#7d7350',hi:1.45,az:-.9,el:.38,st:.12,gl:'#ffd8a0',rim:'#ffc79a',lamp:.55,cl:'#ffd6cf'},
 night:{n:'กลางคืน',top:'#0a1338',mid:'#1c2f66',low:'#4a5f9c',fog:'#2a3c70',sun:'#a9c0ff',si:1.5,hs:'#8197dc',hg:'#4b5478',hi:1.6,az:.55,el:.8,st:1,gl:'#dfe8ff',rim:'#7f9cf0',lamp:1,cl:'#53669f'}};
const Garden=(()=>{
  let seed=7;const rnd=()=>{seed=seed*16807%2147483647;return seed/2147483647},rr=(a,b)=>a+rnd()*(b-a),V=(x,y,z)=>new THREE.Vector3(x,y,z),C=c=>new THREE.Color(c),ss=THREE.MathUtils.smoothstep,lerp=THREE.MathUtils.lerp;
  const U={t:{value:0},g:{value:.8},wind:{value:1}},scene=new THREE.Scene();
  const height=(x,z)=>{const d=Math.hypot(x,z+1);return .16*Math.exp(-d*d/5)-.16+.05*Math.sin(x*.9)*Math.cos(z*.7)*ss(d,2,5)+(d>8?1.5*ss(d,8,26):0)};
  /* ฟ้า */
  const skyU={top:{value:C('#000')},mid:{value:C('#000')},low:{value:C('#000')},gl:{value:C('#000')},sd:{value:V(0,1,0)},st:{value:0},t:U.t,ng:{value:0}};
  const sky=new THREE.Mesh(new THREE.SphereGeometry(80,32,20),new THREE.ShaderMaterial({side:THREE.BackSide,depthWrite:false,fog:false,uniforms:skyU,vertexShader:'varying vec3 d;void main(){d=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
   fragmentShader:`uniform vec3 top,mid,low,gl,sd;uniform float st,t,ng;varying vec3 d;float h(vec3 p){return fract(sin(dot(p,vec3(12.9,78.2,37.7)))*43758.5);}
   void main(){vec3 n=normalize(d);float y=n.y;vec3 c=mix(low,mid,smoothstep(0.,.24,y));c=mix(c,top,smoothstep(.18,.62,y));float s=max(dot(n,sd),0.);c+=gl*(pow(s,18.)*.16+pow(s,220.)*.35)*(1.-ng*.6);c=mix(c,gl,smoothstep(.9986,.9990,s));
   vec3 q=n*70.,f=floor(q);float r=h(f);if(r>.985){float e=length(fract(q)-.5);c+=st*smoothstep(.34,.0,e)*(.55+.45*sin(t*1.5+r*900.))*smoothstep(.05,.3,y);}
   gl_FragColor=vec4(c,1.);
   #include <colorspace_fragment>
   }`}));sky.renderOrder=-1;scene.add(sky);scene.fog=new THREE.Fog('#fff',11,42);
  const hemi=new THREE.HemisphereLight('#fff','#888',1),sun=new THREE.DirectionalLight('#fff',2),lamp=new THREE.PointLight('#ffb765',0,6,1.6);lamp.position.set(-.35,1.25,1.9);
  sun.castShadow=true;sun.shadow.mapSize.set(1024,1024);Object.assign(sun.shadow.camera,{left:-3.6,right:3.6,top:4.6,bottom:-3,near:1,far:24});sun.shadow.bias=-.0006;sun.shadow.normalBias=.025;sun.shadow.radius=4;scene.add(hemi,sun,sun.target,lamp);

  /* พื้น */
  const lam=o=>new THREE.MeshLambertMaterial(o);
  {const pg=new THREE.PlaneGeometry(1,1,120,120),p=pg.attributes.position,k=[],a=C('#6fae3f'),b=C('#8cc552'),d=C('#4f8f33'),c=C();
   for(let i=0;i<p.count;i++){const u=p.getX(i)*2,v=p.getY(i)*2,x=Math.sign(u)*Math.pow(Math.abs(u),2.2)*44,z=Math.sign(v)*Math.pow(Math.abs(v),2.2)*44;p.setXYZ(i,x,height(x,z),-z);
    p.setZ(i,z);c.copy(a).lerp(b,.5+.5*Math.sin(x*.8+Math.sin(z*.9)*2)).lerp(d,.35*(.5+.5*Math.sin(z*1.7-x*.6)));k.push(c.r,c.g,c.b)}
   pg.setAttribute('color',new THREE.Float32BufferAttribute(k,3));const ix=pg.index.array;for(let i=0;i<ix.length;i+=3){const t=ix[i];ix[i]=ix[i+1];ix[i+1]=t}pg.computeVertexNormals();const m=new THREE.Mesh(pg,lam({vertexColors:true}));m.receiveShadow=true;scene.add(m)}
  /* พืชที่ไหวตามลม: ใช้ normal เดียวต่อใบ เพื่อให้แสงนุ่ม */
  const plant=(o,sway,extra='')=>{const m=lam({side:THREE.DoubleSide,...o});m.customProgramCacheKey=()=>sway+extra;m.onBeforeCompile=s=>{Object.assign(s.uniforms,{uT:U.t,uG:U.g,uW:U.wind},m.userData.u||{});
    s.vertexShader='uniform float uT,uG,uW;attribute vec3 aN;attribute vec3 aC;attribute float aB;varying vec3 vC;'+(m.userData.pars||'')+'\n'+s.vertexShader.replace('#include <defaultnormal_vertex>','vec3 transformedNormal=normalMatrix*aN;').replace('#include <begin_vertex>','vec3 transformed=position;vC=aC;'+extra)
     .replace('#include <project_vertex>',`vec4 mvPosition=instanceMatrix*vec4(transformed,1.);${sway}mvPosition=modelViewMatrix*mvPosition;gl_Position=projectionMatrix*mvPosition;`);
    s.fragmentShader='varying vec3 vC;\n'+s.fragmentShader.replace('#include <normal_fragment_begin>','vec3 normal=normalize(vNormal);vec3 nonPerturbedNormal=normal;').replace('#include <color_fragment>','diffuseColor.rgb*=vC;')};return m};
  const inst=(geo,mat,list,par=scene)=>{const g=geo.clone(),n=list.length,N=new Float32Array(n*3),K=new Float32Array(n*3),B=new Float32Array(n),m=new THREE.InstancedMesh(g,mat,n),o=new THREE.Object3D();
    list.forEach((e,i)=>{o.position.copy(e.p);o.quaternion.copy(e.q);o.scale.copy(e.s);o.updateMatrix();m.setMatrixAt(i,o.matrix);e.n.toArray(N,i*3);e.c.toArray(K,i*3);B[i]=e.b||0});
    g.setAttribute('aN',new THREE.InstancedBufferAttribute(N,3));g.setAttribute('aC',new THREE.InstancedBufferAttribute(K,3));g.setAttribute('aB',new THREE.InstancedBufferAttribute(B,1));m.receiveShadow=true;m.frustumCulled=false;par.add(m);return m};
  const tri=(a,ix)=>{const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(a,3));g.setAttribute('normal',new THREE.Float32BufferAttribute(a.map((_,i)=>i%3===1?1:0),3));g.setIndex(ix);return g};
  const quat=(x,y,z)=>new THREE.Quaternion().setFromEuler(new THREE.Euler(x,y,z,'YXZ')),UP=V(0,1,0);
  const wave='float w=sin(uT*1.6+mvPosition.x*1.3+mvPosition.z*.9)*.5+sin(uT*2.7+mvPosition.x*3.)*.2;';
  {const L=[],a=C('#5c9c35'),b=C('#a4d65e'),d=C('#417f2c');for(let i=0;i<11000;i++){const r=.25+Math.pow(rnd(),.62)*8.5,t=rnd()*6.283,x=Math.cos(t)*r,z=Math.sin(t)*r+.6;if(z>6.2)continue;const near=Math.hypot((x-.2)/1.35,(z-1.55)/.8)<1,h=(near?.05:rr(.09,.2))*(1+r*.05);
    L.push({p:V(x,height(x,z)-.01,z),q:quat(rr(-.25,.25),rnd()*6.28,rr(-.25,.25)),s:V(1+r*.12,h,1),n:UP,c:C().copy(a).lerp(b,rnd()*.75).lerp(d,rnd()*.45)})}
   inst(tri([-.011,0,0,.011,0,0,-.007,.55,.05,.007,.55,.05,0,1,.16],[0,1,2,1,3,2,2,3,4]),plant({},wave+'mvPosition.x+=w*.045*position.y*uW;'),L)}
  /* ดอกไม้บนพื้น */
  {const L=[],S=[],cs=['#ffffff','#ffffff','#ffe27a','#ff9fc0','#b9a2ff'];for(let i=0;i<300;i++){const r=1.5+Math.pow(rnd(),.7)*6.5,t=rnd()*6.283,x=Math.cos(t)*r,z=Math.sin(t)*r;if(z>5||Math.hypot(x-.1,(z-1.5)*1.3)<1.05)continue;const h=rr(.12,.23),y=height(x,z),c=C(cs[rnd()*5|0]),s=rr(.026,.044);
    for(let k=0;k<5;k++)L.push({p:V(x,y+h,z),q:quat(.35,k*1.2566,0),s:V(s,s,s),n:UP,c});L.push({p:V(x,y+h+.008,z),q:quat(0,0,0),s:V(s*.35,s,s*.35),n:UP,c:C('#f7b52c')})}
   inst(tri([0,0,0,-.5,.12,.7,.5,.12,.7,0,.1,1.25],[0,1,2,1,3,2]),plant({},wave+'mvPosition.x+=w*.012*uW;'),L)}

  /* ต้นไม้ */
  const tree=new THREE.Group();tree.position.set(-.12,height(-.12,-1)-.03,-1);scene.add(tree);const clusters=[],P=[],N=[],BB=[],AX=[],IX=[];
  const tube=(pts,r0,r1,b)=>{const cv=new THREE.CatmullRomCurve3(pts),n=pts.length*5,m=8,f=cv.computeFrenetFrames(n),o=P.length/3;for(let i=0;i<=n;i++){const t=i/n,p=cv.getPointAt(t),r=lerp(r0,r1,Math.pow(t,.8))*(b===0?1+.9*Math.exp(-t*9):1);for(let j=0;j<m;j++){const a=j/m*6.283,d=f.normals[i].clone().multiplyScalar(Math.cos(a)).addScaledVector(f.binormals[i],Math.sin(a)),rk=r*(1+.1*Math.sin(j*2.4+t*3));P.push(p.x+d.x*rk,p.y+d.y*rk,p.z+d.z*rk);N.push(d.x,d.y,d.z);AX.push(p.x,p.y,p.z);BB.push(b)}}
    for(let i=0;i<n;i++)for(let j=0;j<m;j++){const a=o+i*m+j,c=o+i*m+(j+1)%m;IX.push(a,c,a+m,c,c+m,a+m)}};
  const fork=V(.16,1.42,0);tube([V(0,0,0),V(-.05,.45,.02),V(.05,.95,.03),fork],.15,.1,0);clusters.push({p:V(.14,2.3,0),r:.62,b:.08});tube([fork,V(.12,1.8,.0),V(.14,2.3,0)],.085,.03,.02);
  for(let i=0;i<6;i++){const a=i/6*6.283+.35,R=rr(.95,1.2),y=rr(1.95,2.2),e=V(.12+Math.cos(a)*R,y,Math.sin(a)*R*.86),b=.16+i*.05,m=fork.clone().lerp(e,.5).add(V(0,.02,0));tube([fork.clone().add(V(0,-.08+i*.02,0)),m,e],.066,.026,b-.06);clusters.push({p:e,r:rr(.5,.6),b});
    for(const s of[-1,1]){const a2=a+s*.42,R2=R*rr(1.18,1.4),y2=y+rr(-.22,.12),q=V(.12+Math.cos(a2)*R2,y2,Math.sin(a2)*R2*.84),bb=.4+rnd()*.26;tube([m,m.clone().lerp(q,.55).add(V(0,.06,0)),q],.034,.013,bb-.06);clusters.push({p:q,r:rr(.34,.46),b:bb})}
    clusters.push({p:V(.12+Math.cos(a+.5)*.56,rr(2.42,2.62),Math.sin(a+.5)*.5),r:rr(.42,.54),b:.3+i*.045})}
  const bg=new THREE.BufferGeometry();bg.setAttribute('position',new THREE.Float32BufferAttribute(P,3));bg.setAttribute('normal',new THREE.Float32BufferAttribute(N,3));bg.setAttribute('aA',new THREE.Float32BufferAttribute(AX,3));bg.setAttribute('aB',new THREE.Float32BufferAttribute(BB,1));bg.setIndex(IX);
  const bark=lam({color:'#6e4a38'}),barkFx=s=>{s.uniforms.uG=U.g;s.vertexShader='uniform float uG;attribute vec3 aA;attribute float aB;\n'+s.vertexShader.replace('#include <begin_vertex>','vec3 transformed=mix(aA,position,aB<=0.?1.:smoothstep(aB,aB+.14,uG));')};bark.onBeforeCompile=barkFx;
  const trunk=new THREE.Mesh(bg,bark);trunk.castShadow=trunk.receiveShadow=true;trunk.customDepthMaterial=new THREE.MeshDepthMaterial({depthPacking:THREE.RGBADepthPacking});trunk.customDepthMaterial.onBeforeCompile=barkFx;tree.add(trunk);
  /* แกนพุ่ม: ทำให้พุ่มดูทึบ และเป็นตัวทอดเงา */
  const coreM=lam({color:'#fff'}),cores=new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1,2),coreM,clusters.length);cores.castShadow=true;cores.frustumCulled=false;tree.add(cores);
  const leafL=[],mid=V(.12,2.05,0);clusters.forEach(c=>{const n=Math.round(1900*c.r*c.r+90);for(let i=0;i<n;i++){const d=V(rr(-1,1),rr(-1,1),rr(-1,1));if(d.length()>1||d.length()<.1){i--;continue}d.normalize();const r=c.r*rr(.72,1.08),p=c.p.clone().add(d.clone().multiply(V(r,r*.8,r)));
    const out=p.clone().sub(mid).multiply(V(.6,1.1,.6)).normalize(),nn=d.clone().multiplyScalar(.75).add(out).normalize(),ao=THREE.MathUtils.clamp(.8+.24*nn.y+.2*(p.y-1.9),.6,1.12);
    leafL.push({p,q:new THREE.Quaternion().setFromUnitVectors(UP,d).multiply(quat(rr(-.7,.7),rnd()*6.28,rr(-.7,.7))),s:V(1,1,1).multiplyScalar(rr(.08,.125)),n:nn,c:C().setRGB(rnd(),ao,rnd()),b:c.b+rnd()*.12})}});
  const leafU={l0:{value:C()},l1:{value:C()},l2:{value:C()},f0:{value:C()},f1:{value:C()},fr:{value:1}},leafM=plant({},wave+'mvPosition.xyz+=vec3(w,.35*w,.3*w)*.035*uW*(.5+aC.x);',
    'transformed*=smoothstep(aB,aB+.16,uG);{float bl=fr*smoothstep(.58,.93,uG);vec3 lf=mix(mix(l0,l1,aC.x),l2,step(.72,aC.z));vec3 ff=mix(f0,f1,aC.z);vC=mix(lf,ff,step(1.-bl+.0001,aC.x*.999))*aC.y;}');
  leafM.userData={u:leafU,pars:'uniform vec3 l0,l1,l2,f0,f1;uniform float fr;'};
  const leaves=inst(tri([0,0,-.62,-.42,.1,-.05,.42,.1,-.05,-.3,.06,.42,.3,.06,.42,0,-.04,.6],[0,1,2,1,3,2,2,3,4,3,5,4]),leafM,leafL,tree);leaves.receiveShadow=false;
  /* ผล */
  const fr=[];clusters.filter((c,i)=>i%2===0||c.r<.47).forEach(c=>{for(let i=0;i<3;i++){const a=rnd()*6.28;fr.push(c.p.clone().add(V(Math.cos(a)*c.r*1.04,-c.r*rr(-.3,.5),Math.sin(a)*c.r*1.04)))}});
  const fruitM=lam({color:'#f00'}),fruit=new THREE.InstancedMesh(new THREE.SphereGeometry(.075,14,10),fruitM,fr.length);fruit.frustumCulled=false;tree.add(fruit);
  /* ต้นอ่อน */
  const sprout=new THREE.Group();sprout.position.set(-.12,height(-.12,-1)+.02,-1);scene.add(sprout);{const st=new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([V(0,0,0),V(.02,.2,0),V(0,.42,.02)]),10,.018,7),lam({color:'#79ad45'}));sprout.add(st);const s=new THREE.SphereGeometry(1,16,10);for(const k of[-1,1]){const l=new THREE.Mesh(s,lam({color:k<0?'#8cc54c':'#a5d95f'}));l.scale.set(.17,.02,.085);l.position.set(k*.15,.46,.02);l.rotation.z=k*.45;l.castShadow=true;sprout.add(l)}const dirt=new THREE.Mesh(s,lam({color:'#7b5638'}));dirt.scale.set(.34,.07,.3);sprout.add(dirt)}

  /* ฉากหลัง: ต้นไม้ไกล เมฆ */
  {const o=new THREE.Object3D(),n=70,far=new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1,2),lam({color:'#fff'}),n*3),c=C();let k=0;for(let i=0;i<n;i++){const a=-2.75+rnd()*2.35,d=rr(17,34),x=Math.cos(a)*d,z=Math.sin(a)*d,s=rr(.55,1.15),y=height(x,z);c.set('#4f8d47').lerp(C('#86b85a'),rnd());for(let j=0;j<3;j++){o.position.set(x+(j-1)*s*.7,y+s*(j===1?1.15:.65),z);o.scale.set(s*.85,s*(j===1?1.05:.75),s*.8);o.updateMatrix();far.setMatrixAt(k,o.matrix);far.setColorAt(k++,c)}}scene.add(far)}
  const cloudM=new THREE.MeshLambertMaterial({color:'#fff',emissive:'#fff',emissiveIntensity:.62,fog:false}),clouds=[];
  for(const[x,y,z,s]of[[-9,10.5,-30,1.5],[10,14,-33,1.8],[2,19,-36,1.5],[-15,17,-38,1.9],[19,9.5,-38,1.3]]){const g=new THREE.Group();for(const[a,b,r]of[[0,0,1],[1.1,-.12,.78],[-1.15,-.1,.82],[.5,.45,.8],[-.5,.38,.7],[2,-.25,.5],[-2,-.25,.48]]){const m=new THREE.Mesh(new THREE.SphereGeometry(1,18,12),cloudM);m.position.set(a,b,0);m.scale.set(r*1.05,r*.72,r*.7);g.add(m)}g.position.set(x,y,z);g.scale.setScalar(s);g.userData.x=x;scene.add(g);clouds.push(g)}

  /* ของรอบต้น */
  const box=(w,h,d,c,p,x=0,y=0,z=0,ry=0)=>{const m=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),lam({color:c}));m.position.set(x,y,z);m.rotation.y=ry;m.castShadow=m.receiveShadow=true;p.add(m);return m};
  const books=new THREE.Group();books.position.set(-.78,height(-.78,1.35)+.01,1.35);books.rotation.y=.35;scene.add(books);
  [['#2f8f83','.52'],['#e9a13b','.48'],['#d5574f','.5'],['#4a6fc4','.44']].forEach(([c,w],i)=>{const g=new THREE.Group();g.position.y=.045+i*.088;g.rotation.y=[0,.12,-.1,.2][i];books.add(g);w=+w;box(w,.014,.36,c,g,0,.036);box(w,.014,.36,c,g,0,-.036);box(.014,.086,.36,c,g,-w/2,0);box(w-.03,.06,.33,'#fbf4e4',g,.004,0)});
  {const cup=new THREE.Mesh(new THREE.CylinderGeometry(.062,.05,.095,20),lam({color:'#ffffff'}));cup.position.set(.03,.405,.02);cup.castShadow=true;const tea=new THREE.Mesh(new THREE.CircleGeometry(.054,20),lam({color:'#8a5a34'}));tea.rotation.x=-Math.PI/2;tea.position.set(.03,.4535,.02);const h=new THREE.Mesh(new THREE.TorusGeometry(.03,.009,8,16),lam({color:'#fff'}));h.position.set(.105,.405,.02);books.add(cup,tea,h)}
  /* หนังสือที่กางตอนโฟกัส */
  const open=new THREE.Group();open.position.set(.5,height(.5,2.05)+.03,2.02);open.rotation.y=-.06;scene.add(open);
  const page=(s,mat)=>{const g=new THREE.PlaneGeometry(.27,.34,10,1);g.rotateX(-Math.PI/2);g.translate(.135,0,0);const p=g.attributes.position;for(let i=0;i<p.count;i++){const x=p.getX(i);p.setY(i,.035*Math.sin(Math.min(1,x/.27)*2.6)+.012)}if(s<0){g.scale(-1,1,1);const a=g.index.array;for(let i=0;i<a.length;i+=3){const t=a[i];a[i]=a[i+1];a[i+1]=t}}g.computeVertexNormals();return new THREE.Mesh(g,mat)};
  const ptx=(()=>{const c=document.createElement('canvas');c.width=128;c.height=160;const x=c.getContext('2d');x.fillStyle='#fffaf0';x.fillRect(0,0,128,160);x.fillStyle='#b9ae9c';for(let i=0;i<11;i++)x.fillRect(16,18+i*12,i%4===3?58:96,3);x.fillStyle='#f3a9bd';x.fillRect(16,18,60,5);const t=new THREE.CanvasTexture(c);t.colorSpace=THREE.SRGBColorSpace;return t})(),pm=lam({map:ptx,side:THREE.DoubleSide});
  box(.58,.014,.37,'#c9506b',open,0,.002);open.add(page(1,pm),page(-1,pm));const flip=page(1,pm);open.add(flip);open.traverse(m=>{m.receiveShadow=true});
  /* โคมแขวน */
  const lanM=new THREE.MeshLambertMaterial({color:'#ff8a63',emissive:'#ff8a3a',emissiveIntensity:0}),lans=[[-.95,1.62,.45,.55],[1.12,1.56,.35,.6],[.45,1.72,.95,.45]].map(([x,y,z,l],i)=>{const g=new THREE.Group();g.position.set(x,y+l,z);const b=new THREE.Mesh(new THREE.SphereGeometry(.125,20,14),lanM);b.scale.y=.86;b.position.y=-l;const s=new THREE.Mesh(new THREE.CylinderGeometry(.004,.004,l,4),lam({color:'#7b5a3c'}));s.position.y=-l/2;g.add(b,s);for(const k of[-1,1]){const c=new THREE.Mesh(new THREE.CylinderGeometry(.05,.05,.022,14),lam({color:'#8f6a2c'}));c.position.y=-l+k*.107;g.add(c)}for(let r=-2;r<=2;r++){const t=new THREE.Mesh(new THREE.TorusGeometry(Math.sqrt(1-Math.pow(r*.32,2))*.1255,.0022,4,28),lam({color:'#c4552f'}));t.rotation.x=Math.PI/2;t.position.y=-l+r*.034;g.add(t)}tree.add(g);g.position.sub(tree.position);g.position.z-=0;g.userData.i=i;return g});

  /* กลีบร่วง หิ่งห้อย ผีเสื้อ */
  const petG=tri([0,0,-.5,-.38,.08,0,.38,.08,0,0,0,.5],[0,1,2,1,3,2]),fallN=70,fall=new THREE.InstancedMesh(petG,lam({side:THREE.DoubleSide}),fallN),fd=Array.from({length:fallN},()=>[rr(-1.7,1.9),rnd()*10,rr(-2,.9),rr(.16,.3),rnd()*6.28]);fall.frustumCulled=false;scene.add(fall);
  const gN=420,litter=new THREE.InstancedMesh(petG,lam({side:THREE.DoubleSide}),gN);litter.receiveShadow=true;{const o=new THREE.Object3D();for(let i=0;i<gN;i++){const r=Math.sqrt(rnd())*2.3,a=rnd()*6.28,x=-.05+Math.cos(a)*r,z=-.7+Math.sin(a)*r;o.position.set(x,height(x,z)+rr(.06,.12),z);o.rotation.set(rr(-.4,.4),rnd()*6,rr(-.4,.4));o.scale.setScalar(rr(.05,.085));o.updateMatrix();litter.setMatrixAt(i,o.matrix)}}scene.add(litter);
  const ff=new THREE.BufferGeometry(),fp=[];for(let i=0;i<46;i++)fp.push(rr(-3,3),rr(.25,2),rr(-2.5,3));ff.setAttribute('position',new THREE.Float32BufferAttribute(fp,3));const ffM=new THREE.ShaderMaterial({transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,uniforms:{t:U.t,a:{value:0},pr:{value:1}},vertexShader:'uniform float t,pr;varying float k;void main(){vec3 p=position;float s=position.x*9.+position.z*5.;p+=vec3(sin(t*.4+s),sin(t*.6+s*1.7)*.5,cos(t*.35+s))*.35;k=pow(.5+.5*sin(t*1.3+s*3.),2.);vec4 m=modelViewMatrix*vec4(p,1.);gl_PointSize=pr*70./-m.z;gl_Position=projectionMatrix*m;}',fragmentShader:'uniform float a;varying float k;void main(){float d=length(gl_PointCoord-.5)*2.;float g=pow(max(0.,1.-d),3.)*1.4+smoothstep(.2,.1,d);gl_FragColor=vec4(vec3(1.,.86,.42)*g*k*a,1.);}'}),flies=new THREE.Points(ff,ffM);flies.frustumCulled=false;scene.add(flies);
  const bfs=[['#ff9a3c',1.05,.95,1.3],['#5aa9ff',-1.25,1.15,.7]].map(([c,x,y,z],i)=>{const g=new THREE.Group(),sh=new THREE.Shape();sh.moveTo(0,-.02);sh.bezierCurveTo(.05,.09,.13,.1,.12,.02);sh.bezierCurveTo(.12,-.02,.08,-.02,.06,-.025);sh.bezierCurveTo(.1,-.06,.06,-.12,0,-.04);const w=[1,-1].map(s=>{const m=new THREE.Mesh(new THREE.ShapeGeometry(sh,8),new THREE.MeshLambertMaterial({color:c,side:THREE.DoubleSide,emissive:c,emissiveIntensity:.25}));const h=new THREE.Group();m.rotation.x=-Math.PI/2;m.scale.x=s;h.add(m);g.add(h);return h});const b=new THREE.Mesh(new THREE.CapsuleGeometry(.007,.07,3,6),lam({color:'#33251f'}));b.rotation.x=Math.PI/2;g.add(b);scene.add(g);return{g,w,x,y,z,i}});

  /* ปรับตามค่า */
  const O=new THREE.Object3D();let gl=0,sp=SPECIES[1],cur=null,from=null,kf=1;
  function grow(g){gl=g;const T=.12,big=g>=T,u=(g-T)/(1-T);tree.visible=big;sprout.visible=!big;sprout.scale.setScalar(.7+g/T*1.3);sprout.children[0].visible=sprout.children[1].visible=sprout.children[2].visible=g>0.004;U.g.value=big?.24+.76*u:0;const s=big?.42+.58*Math.pow(u,.8):.3;tree.scale.setScalar(s);
    clusters.forEach((c,i)=>{const k=ss(U.g.value,c.b,c.b+.2)*c.r*.76;O.position.copy(c.p);O.quaternion.identity();O.scale.set(k+1e-4,k*.8+1e-4,k+1e-4);O.updateMatrix();cores.setMatrixAt(i,O.matrix)});cores.instanceMatrix.needsUpdate=true;
    const f=sp.fruit?ss(U.g.value,.78,1):0;fruit.visible=f>0;fr.forEach((p,i)=>{O.position.copy(p);O.scale.setScalar(Math.max(1e-4,f*(.8+i%3*.16)));O.updateMatrix();fruit.setMatrixAt(i,O.matrix)});fruit.instanceMatrix.needsUpdate=true;
    const bl=ss(U.g.value,.6,.93)*Math.min(1,sp.fr*1.2);coreM.color.set(sp.leaf[2]).lerp(C(sp.fl),sp.fr>=.9?bl*.86:0).multiplyScalar(.8);coreM.emissive.copy(coreM.color).multiplyScalar(.16);litter.visible=fall.visible=big&&(sp.fr>.2?bl>.15:false);litter.count=Math.round(gN*Math.min(1,bl));lans.forEach(l=>{l.visible=g>.5;l.scale.setScalar(1/s)})}
  function species(i){sp=SPECIES[i];const L=leafU;L.l0.value.set(sp.leaf[0]);L.l1.value.set(sp.leaf[1]);L.l2.value.set(sp.leaf[2]);L.f0.value.set(sp.fl);L.f1.value.set(sp.fl2||sp.fl);L.fr.value=sp.fr;if(sp.fruit)fruitM.color.set(sp.fruit);fall.material.color.set(sp.fl2||sp.fl).lerp(C(sp.fl),.55);litter.material.color.copy(fall.material.color);bark.color.set(['#74513a','#5e4038','#6a4c38','#7a6248','#74583e','#776253'][i]);grow(gl)}
  const cols=['top','mid','low','fog','sun','hs','hg','gl','rim','cl'],nums=['si','hi','az','el','st','lamp'],parse=s=>{const o={};cols.forEach(k=>o[k]=C(s[k]));nums.forEach(k=>o[k]=s[k]);return o};
  function air(k,now){const n=parse(SKY[k]);n.ng=k==='night'?1:0;if(!cur||now){cur=n;from=null;put()}else{from={a:cur,b:n};kf=0}}
  function put(){const c=cur;for(const k of['top','mid','low','gl'])skyU[k].value.copy(c[k]);skyU.st.value=c.st;skyU.ng.value=c.ng;scene.fog.color.copy(c.fog);sun.color.copy(c.sun);sun.intensity=c.si;hemi.color.copy(c.hs);hemi.groundColor.copy(c.hg);hemi.intensity=c.hi;const d=V(Math.sin(c.az)*Math.cos(c.el),Math.sin(c.el),Math.cos(c.az)*Math.cos(c.el));sun.position.copy(d).multiplyScalar(12).add(V(0,1,0));sun.target.position.set(0,.8,0);
    skyU.sd.value.set(Math.sign(c.az)*-.3,.52,-.85).normalize();lamp.intensity=c.lamp*3.2;lanM.emissiveIntensity=c.lamp*1.25;ffM.uniforms.a.value=Math.max(0,c.lamp*1.6-.6);flies.visible=c.lamp>.4;Pet.rim.value.copy(c.rim).multiplyScalar(.34);cloudM.color.copy(c.cl);cloudM.emissive.copy(c.cl);bfs.forEach(b=>b.g.visible=c.lamp<.8)}
  function step(t,dt,read){U.t.value=t;if(from){kf=Math.min(1,kf+dt/1.4);const e=kf*kf*(3-2*kf),n={};for(const k of cols)n[k]=from.a[k].clone().lerp(from.b[k],e);for(const k of[...nums,'ng'])n[k]=lerp(from.a[k],from.b[k],e);cur=n;put();if(kf===1){cur=from.b;from=null}}
    if(fall.visible){fd.forEach(([x,o,z,v,r],i)=>{const k=(t*v+o)%2.6,y=2.2-k;O.position.set(x+Math.sin(t*.7+r)*.22+k*.25,Math.max(y,-.02),z+Math.cos(t*.5+r)*.16);O.rotation.set(t*1.1+r,t*.7+r*2,r);O.scale.setScalar(y<0?1e-4:.075);O.updateMatrix();fall.setMatrixAt(i,O.matrix)});fall.instanceMatrix.needsUpdate=true}
    clouds.forEach((c,i)=>c.position.x=c.userData.x+Math.sin(t*.02+i)*3);lans.forEach((l,i)=>{l.rotation.z=Math.sin(t*1.1+i*2)*.05;l.rotation.x=Math.sin(t*.8+i)*.03});
    bfs.forEach(b=>{if(!b.g.visible)return;const a=t*.32+b.i*2.4;b.g.position.set(b.x+Math.sin(a*1.7)*.5,b.y+Math.sin(a*2.9)*.22,b.z+Math.cos(a)*.42);b.g.rotation.set(.35,a+1.5,0);const f=Math.sin(t*15+b.i)*.95;b.w[0].rotation.z=f;b.w[1].rotation.z=-f});
    const s=open.scale.x+((read?1:.0001)-open.scale.x)*Math.min(1,dt*5);open.scale.setScalar(s);open.visible=s>.01;const c=t%13;flip.rotation.z=c<1.3?Math.PI*ss(c,0,1.3):0;flip.visible=c<1.3}
  return{scene,U,books,open,step,grow,species,air,height,ffM,sun,get g(){return gl}}
});


/* ตัวควบคุม: หน้าเว็บเรียก G3.mount(กล่อง, ค่า) กับ G3.set(ค่า) ผ้าใบเป็นอันเดิมเสมอ แม้หน้าเว็บวาดใหม่ */
window.G3=(()=>{
  const V=THREE.MathUtils,still=matchMedia('(prefers-reduced-motion:reduce)').matches,POS=[[[.5,1.45]],[[.5,1.5],[-.58,1.3]],[[.36,1.68],[1.02,1.12],[-.6,1.3]]];
  let R,G,cam,cv,box,ro,o={},pets=[],W=1,H=1,dpr=1,az=0,el=0,vaz=0,drag=null,look=0,clock=0,last=0,raf=0,n=0,t0=0,slow=0,key='',lost=null;
  function size(){if(!box)return;W=box.clientWidth||1;H=box.clientHeight||1;R.setPixelRatio(o.eco?Math.min(dpr,1.25):dpr);R.setSize(W,H,false);G.ffM.uniforms.pr.value=R.getPixelRatio();cam.aspect=W/H}
  function init(){
    cv=document.createElement('canvas');cv.style.cssText='position:absolute;inset:0;width:100%;height:100%;display:block;touch-action:none';cv.setAttribute('role','img');cv.setAttribute('aria-label','สวน 3 มิติ ลากเพื่อหมุนดู แตะสัตว์เพื่อเล่น');
    R=new THREE.WebGLRenderer({canvas:cv,antialias:true,powerPreference:'low-power'});R.shadowMap.enabled=true;R.shadowMap.type=THREE.PCFSoftShadowMap;dpr=Math.min(devicePixelRatio||1,2);Pet.init();G=Garden();cam=new THREE.PerspectiveCamera(40,1,.1,120);
    cv.addEventListener('webglcontextlost',e=>{e.preventDefault();cancelAnimationFrame(raf);raf=0;lost?.()});
    cv.addEventListener('pointerdown',e=>{drag={x:e.clientX,y:e.clientY,m:0,t:performance.now()};cv.setPointerCapture(e.pointerId)});
    cv.addEventListener('pointermove',e=>{if(!drag)return;const dx=e.clientX-drag.x,dy=e.clientY-drag.y;drag.m+=Math.abs(dx)+Math.abs(dy);drag.x=e.clientX;drag.y=e.clientY;az=V.clamp(az-dx*.006,-1.15,1.15);el=V.clamp(el+dy*.003,-.1,.42);vaz=-dx*.006});
    const up=e=>{if(drag&&drag.m<9&&performance.now()-drag.t<500&&e.type==='pointerup')tap(e);drag=null};cv.addEventListener('pointerup',up);cv.addEventListener('pointercancel',up);ro=new ResizeObserver(size)}
  function tap(e){const b=cv.getBoundingClientRect(),r=new THREE.Raycaster();r.setFromCamera(new THREE.Vector2((e.clientX-b.left)/W*2-1,1-(e.clientY-b.top)/H*2),cam);const p=pets.find(p=>p.visible&&r.intersectObject(p,true).length);if(!p)return;if(!o.sleep)p.userData.hop=clock;o.onPet?.(p.userData.id);
    if(!still)for(let i=0;i<4;i++){const h=document.createElement('div');h.innerHTML='<svg viewBox="0 0 24 24" width="26" height="26" fill="#ff7f9f" stroke="#fff" stroke-width="1.8"><path d="M12 20C5 15 3 11.500 3 8.500a4.500 4.500 0 0 1 9-1 4.500 4.500 0 0 1 9 1c0 3-2 6.500-9 11.500z"/></svg>';h.style.cssText=`position:absolute;pointer-events:none;left:${e.clientX-b.left-13+(i-1.5)*20}px;top:${e.clientY-b.top-30-i%2*14}px`;box.append(h);h.animate([{opacity:1},{opacity:0,transform:`translate(${(i-1.5)*24}px,-90px) scale(1.3)`}],{duration:1100,delay:i*70,easing:'ease-out',fill:'forwards'}).onfinish=()=>h.remove()}}
  function place(ids){const k=ids.join();if(k===key)return;key=k;pets.forEach(p=>G.scene.remove(p));const at=POS[Math.min(3,ids.length)-1]||[];
    pets=ids.slice(0,3).map((id,i)=>{const p=Pet.get(id),[x,z]=at[i];p.position.set(x,G.height(x,z)+.02,z);p.rotation.y=-x*.16;p.scale.setScalar(.92);p.userData.ph=i*2.3;p.userData.hop??=-9;G.scene.add(p);return p});
    const[bx,bz]=pets.length>1?[-1.15,.5]:[-.78,1.35];G.books.position.set(bx,G.height(bx,bz)+.01,bz);if(pets.length){const[x,z]=at[0];G.open.position.set(x,G.height(x,z+.57)+.03,z+.57)}}
  function set(v){const a=o;o={...o,...v};if(!G)return;if(a.sp!==o.sp||a.sp===undefined)G.species(o.sp);if(a.g!==o.g||a.sp!==o.sp)G.grow(o.g);if(a.air!==o.air)G.air(o.air,!a.air);place((o.pets||[]).filter(i=>PETS.some(p=>p[0]===i)));/* ตัวที่ออกไปผจญภัยไม่อยู่ในสวน เล่มที่กางย้ายไปหาตัวที่ยังอยู่ */pets.forEach(p=>p.visible=p.userData.id!==o.away);const m=pets.find(p=>p.visible);if(m)G.open.position.set(m.position.x,G.height(m.position.x,m.position.z+.57)+.03,m.position.z+.57);if(a.eco!==o.eco)size()}
  function camera(dt){if(!drag){az+=vaz;vaz*=.92;az*=1-Math.min(1,dt*.35);el*=1-Math.min(1,dt*.35)}const port=V.clamp((1.05-W/H)/.5,0,1),a=az+(still?0:Math.sin(clock*.12)*.035),d=V.lerp(7.2,8.7,port);cam.fov=V.lerp(36,41,port);cam.position.set(Math.sin(a)*d+.08,V.lerp(1.25,1.4,port)+el*4,Math.cos(a)*d-.2);cam.lookAt(.08,V.lerp(1.34,1.62,port),-.2);cam.updateProjectionMatrix()}
  function animal(p,dt){const u=p.userData,t=clock+u.ph,h=clock-u.hop,read=o.read&&!o.sleep,br=Math.sin(t*(o.sleep?1.2:2))*.007;u.bod.scale.set(1-br*.5,1+br,1-br*.5);let y=0,r=0;if(h<.9){const k=h/.9;y=Math.abs(Math.sin(k*Math.PI*2))*.16*(1-k*.5);r=Math.sin(k*Math.PI*4)*.1}u.bod.position.y=y;
    const peek=read&&t%17>14.5?1:0;u.pk=(u.pk||0)+(peek-(u.pk||0))*Math.min(1,dt*4);const dn=look*(1-u.pk),s=o.sleep?.1:read?.4:1;u.hd.rotation.set(.03+dn*.5+(o.sleep?.32:0)+Math.sin(t*.7)*.025,Math.sin(t*.43)*.22*s*(1-u.pk)+dn*Math.sin(t*.9)*.08,Math.sin(t*.31)*.07*s+r);
    u.tl.rotation.y=o.sleep?0:Math.sin(t*(h<2?11:1.7))*(h<2?.35:.13);const b=t%4.3,c=b<.16?Math.abs(b/.08-1):1;u.eyes.forEach(x=>x.scale.y=o.sleep?.07:Math.max(.08,Math.min(c,1-dn*.28)))}
  function frame(now){raf=0;if(!cv.isConnected){box=null;return}raf=requestAnimationFrame(frame);if(document.hidden)return;const cap=o.eco?20:drag?60:30;if(now-last<1000/cap-3)return;const dt=Math.min(.1,(now-last)/1000);last=now;clock+=dt;look+=((o.read&&!o.sleep?1:0)-look)*Math.min(1,dt*3);camera(dt);pets.forEach(p=>animal(p,dt));G.step(still?2:clock,dt,!!o.read&&!o.sleep&&pets.some(p=>p.visible));R.render(G.scene,cam);
    /* เครื่องช้า: ลดความคมทีละนิด */
    n++;if(now-t0>1000){const f=n*1000/(now-t0);if(t0&&now-t0<1600&&!drag&&f<cap*.72){if(++slow>2&&dpr>1){dpr=Math.max(1,dpr-.3);slow=0;size()}}else slow=0;n=0;t0=now}}
  return{mount(el,v,onLost){if(!R)init();lost=onLost;if(box!==el){box=el;ro.disconnect();el.replaceChildren(cv);ro.observe(el)}set(v);size();if(!raf){last=t0=performance.now();n=0;raf=requestAnimationFrame(frame)}},set,get on(){return!!raf}}
})();
})();
