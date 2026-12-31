// Invented engineering demonstration only. No plant data, code allowables or analysis approval.
// Coordinate row order is the physical route. All geometry/section dimensions in mm.
function encode(header,rows){return [header.join('\t'),...rows.map(r=>r.join('\t'))].join('\n');}
const main='/DEMO/PROCESS-100/B1',parallel='/DEMO/UTILITY-50/B1',branch='/DEMO/PROCESS-50/B2';
const a=[0,1800,3600,3700,4100,4200,6200,8000,8250,10000,12000,14000];
const b=[0,1600,3200,3400,5200,7000];
const ca=(id,x,y,z)=>[id,x,y,z];
const xyzA=a.map((x,i)=>ca(100+i*10,100000+x,200000,10000));
const xyzB=b.map((x,i)=>ca(300+i*10,100000+x,204000,11500));
const section=(name,id,bore,wt,od,p,t)=>[name,id,bore,wt,p,t,50,25,980,od,177,0,0];
const component=(name,id,type,rigid,weight,ref,radius='')=>[name,id,type,rigid,id===100||id===300||id===500?1:2,weight,ref,radius];
const sup=(name,id,label,type,gap,k,mu,dir)=>[name,id,label,type,gap,k,mu,dir];
const base={
 branchRows:encode(['BranchName','NodeNumber','BoreMm','WallThickness','P1','T1','T2','T3','FluidDensity','OutsideDiameter','MaterialCode','CorrosionAllowance','InsulationThickness'],[section(main,100,100,6.02,114.3,1200,160),section(parallel,300,50,3.91,60.3,800,80)]),
 coordinateRows:encode(['BranchName','NodeNumber','X','Y','Z'],[...xyzA.map(x=>[main,...x]),...xyzB.map(x=>[parallel,...x])]),
 weightRows:encode(['BranchName','NodeNumber','ComponentType','Rigid','Endpoint','Weight','ComponentRefNo','BendRadius'],[
 ...xyzA.map(([id])=>{const [type,r,w]=({130:['FLAN',1,8],140:['VALV',1,40],150:['FLAN',1,8],180:['RIGID',1,18]})[id]||['PIPE',0,0];return component(main,id,type,r,w,'DEMO-M-'+id)}),
 ...xyzB.map(([id])=>{const [type,r,w]=id===330?['RIGID',1,7]:['PIPE',0,0];return component(parallel,id,type,r,w,'DEMO-U-'+id)})]),
 restraintRows:encode(['BranchName','NodeNumber','NodeName','RestraintType','Gap','Stiffness','Friction','Direction'],[
 sup(main,100,'DEMO-ANC-1','ANC',0,1e12,0,''),sup(main,110,'DEMO-REST-1','REST',0,1e12,.3,'+Y'),
 sup(main,120,'DEMO-GUIDE-1','REST',0,1e12,.25,'+Y'),sup(main,120,'DEMO-GUIDE-1','GUI',2,1e12,0,''),
 sup(main,160,'DEMO-STOP-1','LIM',3,1e12,0,''),sup(main,190,'DEMO-REST-2','REST',0,1e12,.2,'+Y'),
 sup(main,210,'DEMO-ANC-2','ANC',0,1e12,0,''),sup(parallel,300,'DEMO-U-ANC','ANC',0,1e12,0,''),
 sup(parallel,310,'DEMO-U-REST','REST',0,1e12,.2,'+Y'),sup(parallel,340,'DEMO-U-GUIDE','GUI',1,1e12,0,'')]),
 dtxrRows:encode(['BranchName','NodeNumber','DTXR'],[[main,130,'WELD NECK FLANGE 150#'],[main,140,'GATE VALVE FLANGED 150#'],[main,150,'WELD NECK FLANGE 150#'],[main,180,'RIGID STRAINER'],[parallel,330,'INLINE INSTRUMENT, RIGID']]),
};
export const RICH_SAMPLE=Object.freeze(base);
// Deliberately incomplete fitting port authorities: inspect and review, do not export as certified fittings.
export const FITTING_REVIEW_SAMPLE=Object.freeze({
 ...base,
 branchRows:base.branchRows+'\n'+section(branch,500,50,3.91,60.3,1200,160).join('\t')+'\n'+section(branch,530,40,3.68,48.3,1200,160).join('\t'),
 coordinateRows:base.coordinateRows+'\n'+[[500,106200,200000,10000],[510,106200,201500,10000],[520,106200,203000,10000],[530,106200,203800,10000],[540,106200,203800,11500],[550,107000,203800,11500]].map(x=>[branch,...x].join('\t')).join('\n'),
 weightRows:base.weightRows+'\n'+[component(branch,500,'TEE',0,0,'DEMO-TEE'),component(branch,510,'PIPE',0,0,'DEMO-P510'),component(branch,520,'PIPE',0,0,'DEMO-P520'),component(branch,530,'REDU',0,0,'DEMO-REDUCER'),component(branch,540,'BEND',0,0,'DEMO-ELBOW',72.45),component(branch,550,'PIPE',0,0,'DEMO-P550')].map(x=>x.join('\t')).join('\n'),
 restraintRows:base.restraintRows+'\n'+sup(branch,540,'DEMO-BR-REST','REST',0,1e12,.3,'+Y').join('\t'),
 dtxrRows:base.dtxrRows+'\n'+[[branch,500,'REDUCING TEE / WELDOLET REVIEW'],[branch,530,'CONCENTRIC REDUCER'],[branch,540,'ELBOW RADIUS REVIEW']].map(x=>x.join('\t')).join('\n')
});
