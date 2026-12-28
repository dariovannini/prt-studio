/* PRT Studio · separazione stem (Demucs v4 htdemucs, ONNX Runtime Web) */
import {InferenceSession,Tensor,env} from './ort-bundle.js';
const NF=4096,HOP=1024,SEG=343980,FR=336,NB=2048,SR=44100;
const WIN=new Float64Array(NF);for(let i=0;i<NF;i++)WIN[i]=.5-.5*Math.cos(2*Math.PI*i/NF);
const NRM=1/Math.sqrt(NF);
/* FFT radix-2 complessa */
const LOG=12,REV=new Uint16Array(NF),CS=new Float64Array(NF/2),SN=new Float64Array(NF/2);
for(let i=0;i<NF;i++){let r=0;for(let b=0;b<LOG;b++)r|=((i>>b)&1)<<(LOG-1-b);REV[i]=r}
for(let i=0;i<NF/2;i++){CS[i]=Math.cos(2*Math.PI*i/NF);SN[i]=-Math.sin(2*Math.PI*i/NF)}
function fft(re,im,inv){for(let i=0;i<NF;i++){const j=REV[i];if(j>i){let t=re[i];re[i]=re[j];re[j]=t;t=im[i];im[i]=im[j];im[j]=t}}
  for(let size=2;size<=NF;size<<=1){const h=size>>1,st=NF/size;for(let i=0;i<NF;i+=size)for(let j=0;j<h;j++){const k=j*st,wr=CS[k],wi=inv?-SN[k]:SN[k],a=i+j,b=a+h,tr=re[b]*wr-im[b]*wi,ti=re[b]*wi+im[b]*wr;re[b]=re[a]-tr;im[b]=im[a]-ti;re[a]+=tr;im[a]+=ti}}}
const refl=(x,pl,pr)=>{const L=x.length,o=new Float64Array(L+pl+pr);for(let i=0;i<o.length;i++){let j=i-pl;if(j<0)j=-j;if(j>=L)j=2*(L-1)-j;o[i]=x[j]}return o};
const RE=new Float64Array(NF),IM=new Float64Array(NF);
/* spettrogramma come htdemucs._spec: [2048 bin][336 frame], reale e immaginario */
function spec(x,outR,outI){const le=Math.ceil(SEG/HOP),pad=HOP/2*3,xp=refl(x,pad,pad+le*HOP-SEG),xs=refl(xp,NF/2,NF/2);
  for(let f=0;f<FR;f++){const s=(f+2)*HOP;for(let i=0;i<NF;i++){RE[i]=xs[s+i]*WIN[i];IM[i]=0}fft(RE,IM,false);for(let k=0;k<NB;k++){outR[k*FR+f]=RE[k]*NRM;outI[k*FR+f]=IM[k]*NRM}}}
/* htdemucs._ispec: torna al tempo, lunghezza SEG */
function ispec(zr,zi,out){const T=FR+4,len=NF+HOP*(T-1),y=new Float64Array(len),w=new Float64Array(len);
  for(let f=0;f<T;f++){const fi=f-2;if(fi<0||fi>=FR){for(let i=0;i<NF;i++)w[f*HOP+i]+=WIN[i]*WIN[i];continue}
    for(let k=0;k<NB;k++){RE[k]=zr[k*FR+fi];IM[k]=zi[k*FR+fi]}RE[NB]=0;IM[NB]=0;for(let k=1;k<NB;k++){RE[NF-k]=RE[k];IM[NF-k]=-IM[k]}IM[0]=0;
    fft(RE,IM,true);const s=f*HOP;for(let i=0;i<NF;i++){y[s+i]+=RE[i]/NF/NRM*WIN[i];w[s+i]+=WIN[i]*WIN[i]}}
  const off=NF/2+HOP/2*3;for(let i=0;i<SEG;i++){const j=off+i;out[i]+=y[j]/(w[j]>1e-11?w[j]:1)}}
function h2f(u16){const o=new Float32Array(u16.length),b=new Uint32Array(o.buffer);for(let i=0;i<u16.length;i++){const h=u16[i],s=(h&0x8000)<<16,e=(h>>10)&31,m=h&1023;
  if(e===0){if(m===0)b[i]=s;else{let e2=-1,mm=m;do{e2++;mm<<=1}while(!(mm&1024));b[i]=s|((112-e2)<<23)|((mm&1023)<<13)}}else if(e===31)b[i]=s|0x7f800000|(m<<13);else b[i]=s|((e+112)<<23)|(m<<13)}return o}
let sess=null,stop=false;
onmessage=async ev=>{const d=ev.data;
  try{if(d.cmd==='load'){env.wasm.numThreads=1;env.wasm.wasmBinary=d.wasm;env.wasm.wasmPaths={mjs:new URL('./ort-glue.js',import.meta.url).href,wasm:new URL('./ort.wasm',import.meta.url).href};const data=h2f(new Uint16Array(d.f16));
      sess=await InferenceSession.create(new Uint8Array(d.graph),{executionProviders:['wasm'],externalData:[{path:'htdemucs.data',data:new Uint8Array(data.buffer)}],graphOptimizationLevel:'all'});postMessage({ok:'load'});return}
    if(d.cmd==='run'){stop=false;const L=d.L.length,ch=[d.L,d.R],stride=Math.floor(SEG*.75),n=Math.max(1,Math.ceil(Math.max(0,L-SEG)/stride)+1);
      const out=[0,1,2,3].map(()=>[new Float32Array(L),new Float32Array(L)]),ws=new Float32Array(L),wt=new Float32Array(SEG),hs=SEG/2;
      for(let i=0;i<SEG;i++)wt[i]=(i<hs?i+1:SEG-i)/hs;
      const xin=new Float32Array(4*NB*FR),tin=new Float32Array(2*SEG),zr=new Float64Array(NB*FR),zi=new Float64Array(NB*FR),t0=Date.now();
      for(let k=0;k<n;k++){if(stop)throw new Error('annullato');const off=k*stride,m=Math.min(SEG,L-off);
        for(let c=0;c<2;c++){const x=new Float64Array(SEG);for(let i=0;i<m;i++)x[i]=ch[c][off+i];tin.set(Float32Array.from(x),c*SEG);
          spec(x,zr,zi);xin.set(Float32Array.from(zr),(2*c)*NB*FR);xin.set(Float32Array.from(zi),(2*c+1)*NB*FR)}
        const r=await sess.run({input:new Tensor('float32',tin,[1,2,SEG]),x:new Tensor('float32',xin,[1,4,NB,FR])}),fo=r.output.data,to=r.add_67.data;
        for(let s=0;s<4;s++)for(let c=0;c<2;c++){const y=new Float64Array(SEG),b0=((s*4)+2*c)*NB*FR,b1=b0+NB*FR;for(let j=0;j<NB*FR;j++){zr[j]=fo[b0+j];zi[j]=fo[b1+j]}ispec(zr,zi,y);
          const tb=(s*2+c)*SEG,o=out[s][c];for(let i=0;i<m;i++)o[off+i]+=(y[i]+to[tb+i])*wt[i]}
        for(let i=0;i<m;i++)ws[off+i]+=wt[i];postMessage({p:(k+1)/n,el:(Date.now()-t0)/1000})}
      for(let s=0;s<4;s++)for(let c=0;c<2;c++){const o=out[s][c];for(let i=0;i<L;i++)o[i]/=ws[i]||1}
      postMessage({ok:'run',out},out.flat().map(a=>a.buffer));return}
    if(d.cmd==='stop'){stop=true}}
  catch(e){postMessage({err:String(e?.message||e)})}};
