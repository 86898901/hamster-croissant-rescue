// A small supersampled scanline painter. All coordinates are in page units.
import { deflateSync } from 'node:zlib'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const S=3, W=1024*S, pixels=new Uint8Array(W*W*3)
type Point=[number,number]
type Paint=string|((x:number,y:number)=>number)
const rgb=(s:string)=>parseInt(s,16)
function ramp(cs:string[]){
  const colors=cs.map(rgb)
  return (u:number)=>{
    const t=Math.min(.999999,Math.max(0,u))*(colors.length-1),i=t|0,f=t-i,a=colors[i],b=colors[i+1]
    return (Math.round((a>>16)*(1-f)+(b>>16)*f)<<16)|
      (Math.round((a>>8&255)*(1-f)+(b>>8&255)*f)<<8)|Math.round((a&255)*(1-f)+(b&255)*f)
  }
}
function grad(x:number,y:number,X:number,Y:number,...cs:string[]){
  const dx=X-x,dy=Y-y,d=dx*dx+dy*dy,c=ramp(cs)
  return (a:number,b:number)=>c(((a-x)*dx+(b-y)*dy)/d)
}
function glow(x:number,y:number,w:number,h:number,...cs:string[]){
  const c=ramp(cs)
  return (a:number,b:number)=>c(Math.sqrt(((a-x)/w)**2+((b-y)/h)**2))
}
const ink='50232a',cream='fff5d9',white='fffde9'
let transform=[1,0,0,1,0,0]
function group(x:number,y:number,r:number,k:number,draw:()=>void){
 const old=transform,c=Math.cos(r)*k,s=Math.sin(r)*k
 const [A,B,C,D,X,Y]=old
 transform=[A*c+C*s,B*c+D*s,C*c-A*s,D*c-B*s,A*x+C*y+X,B*x+D*y+Y]
 draw();transform=old
}
function polygon(points:Point[],paint:Paint,alpha=1){
 const [a,b,c,d,e,f]=transform
 const shape=points.map(([x,y])=>[(x*a+y*c+e)*S,(x*b+y*d+f)*S])
 const rows:number[][]=[]
 let lo=W,hi=0
 for(let j=0;j<shape.length;j++){
   let [x,y]=shape[j],[X,Y]=shape[(j+1)%shape.length]
   if(y>Y){[x,y,X,Y]=[X,Y,x,y]}
   const start=Math.max(0,Math.ceil(y-.5)),end=Math.min(W,Math.ceil(Y-.5))
   if(start>=end)continue
   lo=Math.min(lo,start); hi=Math.max(hi,end)
   for(let l=start;l<end;l++)(rows[l]??=[]).push(Math.ceil(x+(l+.5-y)*(X-x)/(Y-y)-.5))
 }
 const solid=typeof paint==='string'?rgb(paint):0
 const det=a*d-b*c
 for(let l=lo;l<hi;l++){
   const row=rows[l].sort((x,y)=>x-y),v=(l+.5)/S-f
   for(let j=0;j<row.length;j+=2){
    const end=Math.min(W,row[j+1])
    for(let i=Math.max(0,row[j]);i<end;i++){
      const u=(i+.5)/S-e
      const col=typeof paint==='string'?solid:paint((u*d-v*c)/det,(v*a-u*b)/det)
      let p=(l*W+i)*3
      for(let h=16;h>=0;h-=8,p++){
        const t=col>>h&255
        pixels[p]=alpha===1?t:Math.round(pixels[p]*(1-alpha)+t*alpha)
      }
    }
   }
 }
}
function oval(x:number,y:number,w:number,h:number,r=0):Point[]{
 const c=Math.cos(r),s=Math.sin(r),n=Math.max(14,Math.ceil(6*Math.sqrt(Math.max(w,h))))
 return Array.from({length:n},(_,i)=>{
  const u=w*Math.cos(i*2*Math.PI/n),v=h*Math.sin(i*2*Math.PI/n)
  return [x+u*c-v*s,y+u*s+v*c]
 })
}
function stroke(ps:Point[],color:string,width:number,closed=false){
 const r=width/2
 for(let i=0;i<ps.length;i++){
  const [x,y]=ps[i]
  polygon(oval(x,y,r,r),color)
  if(i===ps.length-1&&!closed)break
  const [X,Y]=ps[(i+1)%ps.length],k=r/(Math.hypot(X-x,Y-y)||1),u=(Y-y)*k,v=(x-X)*k
  polygon([[x+u,y+v],[X+u,Y+v],[X-u,Y-v],[x-u,y-v]],color)
 }
}
function E(x:number,y:number,w:number,h:number,p:Paint,r=0,t=0,line=ink,opacity=1){
 const ps=oval(x,y,w,h,r);polygon(ps,p,opacity);if(t)stroke(ps,line,t,true)
}
function path(s:string){
 const q=s.match(/[MLQCZ]|-?[\d.]+/g)!,ps:Point[]=[]
 let i=0,x=0,y=0
 const next=()=>+q[i++]
 while(i<q.length){
  const op=q[i++]
  if(op==='Z')break
  if(op==='M'||op==='L'){ps.push([x=next(),y=next()]);continue}
  let a=next(),b=next(),c=next(),d=next(),X=c,Y=d
  if(op==='C'){X=next();Y=next()}
  else {c=(2*a+X)/3;d=(2*b+Y)/3;a=(2*a+x)/3;b=(2*b+y)/3}
  const n=Math.ceil(Math.sqrt(Math.hypot(a-x,b-y)+Math.hypot(c-a,d-b)+Math.hypot(X-c,Y-d))*1.8)
  for(let j=1;j<=n;j++){
    const t=j/n,u=1-t
    ps.push([x*u**3+3*a*t*u*u+3*c*u*t*t+X*t**3,y*u**3+3*b*t*u*u+3*d*u*t*t+Y*t**3])
  }
  x=X;y=Y
 }
 return ps
}
function P(s:string,p:Paint,t=0,line=ink,alpha=1){
 const ps=path(s);polygon(ps,p,alpha);if(t)stroke(ps,line,t,true)
}
function L(s:string,p=ink,t=5){stroke(path(s),p,t)}
function box(x:number,y:number,w:number,h:number,p:Paint,alpha=1){
 polygon([[x,y],[x+w,y],[x+w,y+h],[x,y+h]],p,alpha)
}
let seed=47
function rand(){seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296}

// Morning kitchen
box(0,0,1024,500,grad(400,0,430,490,'639b96','a1c6aa','719887'))
for(let y=55;y<460;y+=142){
 box(0,y,1024,7,'fff7cb',.4)
 for(let x=(y===197?0:130);x<1024;x+=260)box(x,y,6,142,'fff7cb',.35)
}
box(0,0,500,350,grad(0,0,450,280,'fffdf1','fff2b4','ffe1a2'))
for(const x of [199,452]){box(x,0,44,330,'d79660');box(x,0,33,327,'fff5ca')}
box(0,85,461,31,'fff7d9')
box(0,321,536,58,'b67855');box(0,310,529,42,'ffe6af')
for(let i=0;i<13;i++){
 const x=rand()*245-56,y=80+rand()*172
 L('M60 322 Q55 230 '+x+' '+y,'668254',7)
 E(x,y,34,66,i%2?'85aa65':'598d62',(x-63)/115)
}
P('M-60 264 L151 264 L127 411 L-50 411',grad(0,260,128,370,'f9ab69','bd5c3d'))
box(0,258,164,35,'ef8958')
P('M350 0 L634 0 L1024 447 L651 456','fff5c6',0,ink,.27)
box(0,433,1024,80,'ad6947')
box(0,444,1024,590,grad(0,462,300,1060,'ffe6a6','f8bd76','ce794d'))
// Enamel cup and curling steam
L('M934 262 C1082 187 1062 386 937 383','396564',49)
L('M934 253 C1078 180 1053 378 937 375','78b6a4',31)
E(838,482,183,25,'98503d',0,0,ink,.38)
P('M703 206 Q702 424 753 466 Q830 502 923 466 Q968 426 965 206',grad(706,211,970,230,'bde3bf','65b6a9','307977','28545a'),6,'376667')
E(834,206,132,32,'fff1ca')
E(834,207,119,23,'7e4936')
E(835,214,108,15,'513834')
L('M727 242 Q725 292 736 321','d3ebc4',12)
for(let x of [791,856])P('M'+x+' 169 C'+(x+74)+' 105 '+(x-81)+' 76 '+x+' -18 C'+(x-41)+' 69 '+(x+94)+' 110 '+x+' 169','fff4d7',0,ink,.46)
function blur(){
 const tmp=new Uint8Array(pixels.length)
 for(let pass=0;pass<4;pass++){
  const step=pass%2?3*W:3,r=12
  for(let l=0;l<W;l++)for(let ch=0;ch<3;ch++){
   const base=(pass%2?l*3:l*W*3)+ch
   let sum=0
   for(let i=-r;i<=r;i++)sum+=pixels[base+Math.max(i,0)*step]
   for(let i=0;i<W;i++){
    tmp[base+i*step]=Math.round(sum/(2*r+1))
    sum+=pixels[base+Math.min(W-1,i+r+1)*step]-pixels[base+Math.max(0,i-r)*step]
   }
  }
  pixels.set(tmp)
 }
}
blur()
const kitchenSeed=seed
for(let i=0;i<32;i++){
 const x=120+rand()*500,y=rand()*420
 E(x,y,2+rand()*4,2+rand()*4,white,0,0,ink,.46)
}
seed=kitchenSeed
for(const y of [552,747,980]){
 P('M0 '+y+' L1024 '+(y-43)+' L1024 '+(y-38)+' L0 '+(y+8),'b66443',0,ink,.54)
 L('M0 '+(y+10)+' L1024 '+(y-35),'ffd492',3)
}
for(let i=0;i<125;i++){
 const x=rand()*1090-65,y=460+rand()*590
 E(x,y,rand()*117+9,rand()*2+.5,i%2?'fff0ae':'a04a38',-.043,0,ink,.21)
}
P('M-10 452 L369 452 L979 1024 L563 1024','fff5ba',0,ink,.35)
P('M-10 530 L456 1024 L-10 1024','fffac2',0,ink,.28)
function shadow(x:number,y:number,w:number,h:number){
 for(let i=22;i>0;i--) E(x,y,w*(.48+i/42),h*i/22,'812f24',-.036,0,ink,.037)
}
shadow(691,779,356,66);shadow(232,836,187,32)
// The pastry rolls inward from both points
const crust='732f1a', gold='ffcf55',shine='fff2a2'
function roll(s:string,x:number,y:number,w:number,h:number){
 P(s,glow(x,y,w,h,'ffdf68','ffad24','ef7511','c24a0e','8d3219'),8,crust)
}
roll('M456 581 C365 568 320 469 353 389 Q367 365 384 399 Q404 451 481 465 L554 575',365,428,99,148)
P('M352 420 Q357 365 379 400 Q370 397 365 445',shine)
L('M345 453 Q370 428 400 433',crust,6)
roll('M794 508 Q873 458 898 351 C909 299 946 322 951 389 Q970 485 893 573 L774 576',910,378,79,141)
L('M885 399 Q925 374 952 409',crust,7)
P('M904 375 Q921 310 933 357 Q917 339 915 372',shine)
roll('M782 488 Q867 391 933 438 C992 483 948 609 880 648 L754 562',866,458,78,166)
P('M830 454 Q899 406 933 455 Q882 432 841 478',gold)
P('M482 485 Q637 595 817 454 L842 640 L484 665','84331a',6,crust)
// Sleeping passenger
const pink='fa9580',blush='ffb199'
function ear(x:number,y:number,r:number){
 E(x,y,36,38,grad(x,y-35,x,y+30,'ffcc79','ca602f'),r,7)
 E(x,y+2,23,24,'a74037',r)
 E(x,y+8,20,18,pink,r)
}
P('M595 449 C617 299 782 280 824 404 Q841 452 806 523 Q724 587 611 506',glow(719,357,129,167,'ffda89','f9a13f','c95a29'),8)
P('M648 421 Q684 393 694 423 Q708 404 711 440 C749 391 808 432 806 472 Q786 552 661 521',grad(710,417,747,522,cream,'ffcf94'))
L('M747 369 Q767 376 774 389','df772b',6)
L('M765 360 L780 373','df772b',5)
E(773,477,33,46,'ffe5ba',.61,6)
E(770,485,16,19,pink,.55)
for(let i=0;i<3;i++)E(768+i*12,459+(i-1)**2*5+i*6,4,6,pink,.6)
group(569,414,.21,1,()=>{
 ear(-93,-73,-.4);ear(84,-80,.3)
 const head='M-126 -11 C-114 -134 67 -158 113 -49 Q122 -32 126 -7 C170 58 101 115 1 112 C-97 117 -166 59 -126 -11'
 P(head,glow(-39,-81,170,172,'ffdb89','ffad49','df702b'))
 P('M-132 4 C-104 -27 -56 12 -30 -40 Q-8 -93 3 -97 C25 -95 24 -24 57 -13 Q86 -1 125 -5 C171 66 83 116 0 112 C-95 115 -157 67 -132 4',grad(0,-31,8,112,white,'fff1cd','f7bf86'))
 stroke(path(head),ink,8,true)
 P('M-102 -63 Q-79 -106 -14 -109 Q-76 -93 -102 -45',shine)
 for(let sign of [-1,1]){
  const x=sign*71
  E(x,27,26,15,blush)
  L('M'+(x-19)+' -5 Q'+x+' 14 '+(x+18)+' -7',ink,8)
  for(let i=-1;i<=1;i++)L('M'+(x+i*10)+' 22 L'+(x+i*10-4)+' 29','eb786b',3)
 }
 P('M-14 12 Q-13 4 0 7 Q22 4 10 19 Q-1 30 -14 12',ink)
 L('M-22 28 Q-10 43 0 24 Q12 42 25 27',ink,5)
 for(const s of [-1,1])for(const y of [29,43])L('M'+(s*105)+' '+y+' L'+(s*155)+' '+(y+(y-36)*1.7),ink,3)
})
roll('M509 493 Q433 425 369 489 C315 535 386 645 465 668 L566 552',415,492,85,157)
// Braided tow line loop
function rope(s:string){
 L(s,ink,21);L(s,'bc7035',13);L(s,'ffe2a0',7)
}
rope('M412 471 Q348 527 418 638')
roll('M529 513 C455 475 375 595 411 670 Q442 748 564 761 L614 560',484,566,103,184)
roll('M763 500 C840 443 978 550 923 649 Q890 724 787 744 L696 564',827,537,104,192)
roll('M728 514 C803 496 904 629 850 721 Q824 767 728 783 L660 552',763,571,102,200)
roll('M566 531 C470 508 422 706 516 764 Q559 795 641 783 L656 558',530,590,111,179)
roll('M590 533 Q640 507 702 521 C766 537 804 691 773 769 Q759 811 636 806 Q555 808 539 771 C512 700 536 554 590 533',622,584,157,211)
// Laminated edges and egg wash
for(const s of [
'M377 499 Q391 474 432 476 Q397 483 382 516',
'M404 589 Q399 557 440 506 Q416 549 416 566',
'M431 595 Q455 510 515 517 Q463 534 450 601 L444 586',
'M474 682 Q461 550 562 540 Q499 561 490 642 L484 631',
'M548 662 Q554 512 680 528 Q720 529 736 571 Q696 530 619 559 Q580 573 565 648 L563 627',
'M751 521 Q791 491 847 616 Q805 551 773 554',
'M821 495 Q880 489 913 565 Q866 514 841 518',
'M880 466 Q932 462 944 511 Q918 479 895 482'
])P(s,gold)
for(const s of ['M555 714 Q580 776 701 758 Q590 788 555 714','M563 757 Q609 798 740 767 Q616 814 563 757','M720 553 Q788 618 762 721 Q769 626 720 553','M482 693 Q493 724 521 744 L516 727','M415 632 Q428 684 461 697 Q431 662 415 632','M797 721 Q861 690 847 645 Q853 676 797 721','M871 663 Q915 635 912 595 Q930 629 871 663'])P(s,'fc9b20')
for(const [x,y,w,r] of [[611,551,34,-.32],[665,541,12,.1],[580,577,10,-.64],[508,575,24,-.94],[470,537,18,-.7],[392,492,10,-.45],[800,546,21,.82],[868,511,16,.53],[917,475,11,.36]])E(x,y,w,5,shine,r)
for(const [x,y,w,h] of [[642,653,97,89],[509,630,15,58],[447,616,18,43],[814,623,18,42],[881,587,25,45]]){
 for(let i=0;i<35;i++){
  const a=rand()*6.28,v=Math.sqrt(rand())
  E(x+w*Math.cos(a)*v,y+h*Math.sin(a)*v,1+rand()*5,1+rand()*1.8,i%3?'b94a12':'ffed8a',rand()-.5,0,ink,.58)
 }
}
function paw(x:number,y:number,r:number){
 group(x,y,r,1,()=>{
 P('M-25 -6 C-23 -38 26 -31 25 -3 Q25 25 10 23 Q3 31 -8 23 Q-25 26 -25 -6',grad(0,-15,0,21,cream,'ffa08b'),6)
 L('M-8 23 L-8 12',ink,4);L('M10 23 L9 13',ink,4)
 })
}
paw(529,508,.25);paw(654,515,-.22)
// Skidding crumbs
function crumb(x:number,y:number,k:number){
 group(x,y,rand()-.5,k,()=>{
 E(5,6,13,4,'ad5232',0,0,ink,.45)
 P('M-10 4 L-7 -6 L3 -9 L10 -1 L7 6 L-4 7','e77614',2.7,crust)
 P('M-8 1 L-6 -5 L2 -7 L6 -3',gold)
 })
}
for(const [x,y] of [[905,735],[819,819],[952,706],[872,853],[422,804],[375,878],[955,771],[615,870]]){
 crumb(x,y,1.2);for(let i=0;i<5;i++)crumb(x+rand()*70-35,y+rand()*42-19,.23+rand()*.44)
}
for(let i=0;i<4;i++)L('M'+(307+rand()*26)+' '+(813+i*8)+' L'+(357+rand()*54)+' '+(805+i*8),i%2?'fff7bc':'c57b45',4)
// Little hauler
shadow(224,832,103,11)
group(35,91,0,.89,()=>{
E(83,772,24,21,'fff0cc',0,7)
P('M108 671 Q205 622 257 751 L293 784 L270 815 Q196 845 122 813 Q62 793 108 671',grad(94,702,211,826,'ffa83c','ca5424','9e3820'),8)
P('M158 704 Q207 662 242 742 Q261 784 260 804 Q191 832 173 778',grad(191,704,196,811,cream,'f6b679'))
function foot(x:number,y:number,r:number){
 group(x,y,r,1,()=>{
 P('M-25 -14 Q-4 -20 7 -45 C23 -71 47 -49 39 -19 Q31 12 14 13 L-28 9',grad(5,-45,5,10,'ffb69b','ed785d'),7)
 L('M22 -47 L25 -37',ink,4);L('M35 -41 L34 -32',ink,4)
 })
}
foot(274,807,.12)
P('M149 753 Q179 728 210 784 L236 804 L216 828 Q145 839 133 794',grad(153,749,170,832,'fa9436','bf4725'),7)
foot(223,826,0)
P('M121 672 Q44 678 14 746 L50 738 L39 763 Q91 760 133 687','d72826',7)
P('M91 689 Q56 706 40 729 Q78 718 91 689','ff6550')
P('M93 655 Q167 703 216 653 Q246 692 201 716 Q146 742 89 692 Q74 674 93 655',grad(100,665,120,722,'ff6540','e62721','a41525'),7)
P('M212 673 Q229 646 281 622 L292 652 Q242 711 216 695',cream,7)
rope('M215 702 L391 507')
E(391,507,18,21,'ffd98a',.7,6)
L('M380 493 L404 514',ink,5)
for(let j=0;j<7;j++)L('M'+(282+j*14)+' '+(622-j*15.5)+' L'+(295+j*14)+' '+(622-j*15.5),'71351f',4)
paw(283,628,-.88)
group(136,596,-.29,.94,()=>{
 ear(67,-76,.3)
 const face='M-119 -2 Q-103 -117 -4 -111 L-11 -124 Q11 -121 26 -105 Q78 -99 104 -39 Q155 -7 121 46 Q86 111 -12 103 Q-129 98 -119 -2'
 P(face,glow(-50,-78,159,175,'ffd77b','f59530','cb5120'))
 P('M-96 49 Q-68 -14 0 -9 Q46 -7 57 -50 L65 -81 Q92 -68 104 -39 Q155 -7 121 46 Q86 111 -12 103 Q-83 93 -96 49',grad(0,6,0,100,white,'ffe7b6','f0a969'))
 stroke(path(face),ink,8,true)
 ear(-84,-78,-.4)
 E(-15,22,32,18,'ffad80')
 for(let i=-1;i<=1;i++)L('M'+(-19+i*11)+' 14 L'+(-25+i*11)+' 26','e66b51',4)
 L('M-6 -45 Q10 -24 39 -20 L6 -9',ink,10)
 L('M92 -25 L104 -42',ink,7)
 P('M78 -10 Q80 -23 107 -14 Q116 -10 96 4 Q85 6 78 -10',ink)
 E(91,-11,6,3,'ff9d8c')
 P('M39 30 Q53 5 87 19 Q115 33 96 59 Q87 66 66 50 Q27 65 39 30',white,6)
 L('M37 39 Q68 26 102 44',ink,4)
 L('M72 18 L71 35',ink,3)
 L('M-72 12 L-133 0',ink,4);L('M-69 27 L-145 37',ink,4)
})
P('M155 720 Q173 699 232 672 L253 702 Q224 748 178 751 Q158 746 155 720',grad(175,703,191,747,'fff5cd','ffc587'),7)
paw(241,681,-.88)
for(const [x,y,r,k] of [[53,447,-.6,1],[92,425,-.17,.68],[28,490,-1,.62]]){
 group(x,y,r,k,()=>{
 P('M0 27 C-8 12 -27 -21 -1 -24 C25 -25 9 10 0 27','7cdedb',5)
 E(-4,-13,4,7,white,.25)
 })
}
})
for(const s of ['M311 593 L324 574','M291 583 L295 554','M272 579 L267 562'])L(s,ink,5)


// PNG with horizontal differencing
function chunk(name:string,data:Buffer){
 const out=Buffer.alloc(data.length+12)
 out.writeUInt32BE(data.length);out.write(name,4);data.copy(out,8)
 let crc=-1
 for(const v of out.subarray(4,-4)){
  crc^=v
  for(let k=0;k<8;k++)crc=(crc>>>1)^((crc&1)?0xedb88320:0)
 }
 out.writeUInt32BE(~crc>>>0,out.length-4);return out
}
const raw=Buffer.alloc(3073*1024)
let pos=0
for(let y=0;y<W;y+=S){
 raw[pos++]=1
 const last=[0,0,0]
 for(let x=0;x<W;x+=S)for(let ch=0;ch<3;ch++){
  let total=0
  for(let j=0;j<S;j++)for(let i=0;i<S;i++)total+=pixels[((y+j)*W+x+i)*3+ch]
  const v=Math.round(total/(S*S));raw[pos++]=v-last[ch];last[ch]=v
 }
}
const dir=process.env.OUTPUT_DIR||'/output'
mkdirSync(dir,{recursive:true})
writeFileSync(join(dir,'entry.png'),Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'),chunk('IHDR',Buffer.from('00000400000004000802000000','hex')),chunk('IDAT',deflateSync(raw,{level:9})),chunk('IEND',Buffer.alloc(0))]))
