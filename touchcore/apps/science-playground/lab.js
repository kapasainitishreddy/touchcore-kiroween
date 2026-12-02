/** Dimensionless teaching models demonstrating three different scaling laws.
 * Not an astronomical ephemeris, a clock mechanism or a materials tester.
 * Every model has the form reading = A^pa * B^pb with two relative controls on a 1 to 10 scale. */
export const MODELS={
 gravity:{
  label:'Gravity well',icon:'☼',title:'THE INVERSE-SQUARE LAB',pill:'REAL FORMULA · SIMPLIFIED UNITS',
  a:{key:'mass',label:'Source mass',short:'Mass',event:'SET_MASS'},
  b:{key:'distance',label:'Probe distance',short:'Dist.',event:'SET_DISTANCE'},
  pa:1,pb:-2,readingKey:'signal',readingName:'Relative signal',
  lawText:'signal ∝ mass / distance²',
  learn:{heading:'Distance shadows the signal faster than instinct expects.',body:'The model uses <strong>signal ∝ mass / distance²</strong>. Move the probe twice as far from the source and the signal falls to a quarter. The square in the denominator is unforgiving.'},
  challenges:{
   double:{label:'Double the distance',dm:1,dd:2,question:'Predict first: if you double the distance, what will the signal read?'},
   triple:{label:'Triple the distance',dm:1,dd:3,question:'Predict first: if you triple the distance, what will the signal read?'},
   half:{label:'Halve the distance',dm:1,dd:.5,question:'Predict first: if you halve the distance, what will the signal read?'},
   mass:{label:'Double the source mass',dm:2,dd:1,question:'Predict first: if you double the source mass and keep the distance, what will the signal read?'}
  }
 },
 pendulum:{
  label:'Pendulum',icon:'◠',title:'THE SQUARE-ROOT CLOCK',pill:'REAL FORMULA · SIMPLIFIED UNITS',
  a:{key:'gravity',label:'Gravity strength',short:'Grav.',event:'SET_GRAVITY'},
  b:{key:'length',label:'String length',short:'Len.',event:'SET_LENGTH'},
  pa:-.5,pb:.5,readingKey:'period',readingName:'Relative period',
  lawText:'period ∝ √(length / gravity)',
  learn:{heading:'The pendulum counts slower than the string grows.',body:'The model uses <strong>period ∝ √(length / gravity)</strong>. Quadrupling the string only doubles the period; a heavier pull from below shortens each swing. The root is the quiet restraint that keeps the clock from running wild.'},
  challenges:{
   quad:{label:'Quadruple the length',fa:1,fb:4,question:'Predict first: if you quadruple the string length, what will the period read?'},
   shorten:{label:'Quarter the length',fa:1,fb:.25,question:'Predict first: if you quarter the string length, what will the period read?'},
   heavy:{label:'Quadruple the gravity',fa:4,fb:1,question:'Predict first: if you quadruple gravity and keep the length, what will the period read?'}
  }
 },
 spring:{
  label:'Spring',icon:'∿',title:'THE LINEAR SPRING BENCH',pill:'REAL FORMULA · SIMPLIFIED UNITS',
  a:{key:'stiffness',label:'Spring stiffness',short:'Stiff.',event:'SET_STIFFNESS'},
  b:{key:'stretch',label:'Stretch',short:'Stretch',event:'SET_STRETCH'},
  pa:1,pb:1,readingKey:'force',readingName:'Relative force',
  lawText:'force ∝ stiffness × stretch',
  learn:{heading:'A law without shadows: force follows stretch exactly.',body:'The model uses <strong>force ∝ stiffness × stretch</strong>. Doubling the stretch exactly doubles the force: no square, no root lurking in the dark. Hold it beside the gravity and pendulum laws and the difference is plain.'},
  challenges:{
   double:{label:'Double the stretch',fa:1,fb:2,question:'Predict first: if you double the stretch, what will the force read?'},
   soft:{label:'Halve the stiffness',fa:.5,fb:1,question:'Predict first: if you halve the stiffness and keep the stretch, what will the force read?'},
   both:{label:'Double stiffness and stretch',fa:2,fb:2,question:'Predict first: if you double both stiffness and stretch, what will the force read?'}
  }
 }
};
/** Gravity keeps its original challenge shape (dm/dd) and export names for backwards compatibility. */
export const CHALLENGES=MODELS.gravity.challenges;
export const experimentOf=s=>MODELS[s?.experiment]?s.experiment:'gravity';
export const modelOf=s=>MODELS[experimentOf(s)];
/** Defaults for a model's two controls. */
export const DEFAULTS={gravity:{mass:5,distance:4},pendulum:{gravity:5,length:4},spring:{stiffness:5,stretch:4}};
/** Event contract shared by the app, replay imports and generated regression tests. */
export const CONTROL_EVENTS=['SET_MASS','SET_DISTANCE','SET_GRAVITY','SET_LENGTH','SET_STIFFNESS','SET_STRETCH','NUDGE'];
export function validateLabEvent(type,payload){return CONTROL_EVENTS.includes(type)||type==='PREDICT'?Number.isFinite(payload.value):type==='SET_CHALLENGE'?typeof payload.id==='string':type==='SET_EXPERIMENT'?Boolean(MODELS[payload.id]):['RECORD','CLEAR_LOG'].includes(type)||type==='SET_MODE'&&['gravity','radiation'].includes(payload.mode);}
/** The dimensionless reading of the current model. */
export function readingOf(s){const m=modelOf(s);return (s[m.a.key]??DEFAULTS[experimentOf(s)][m.a.key])**m.pa*(s[m.b.key]??DEFAULTS[experimentOf(s)][m.b.key])**m.pb;}
export const initial={mass:5,distance:4,mode:'gravity',challenge:'double',log:[],message:'Drag the probe or adjust the controls to explore gravity.'};
const onGrid=x=>Math.abs(x*10-Math.round(x*10))<1e-9;
/** Where the probe and source must end up for a challenge, or null if that change leaves the 1 to 10 scale or the 0.1 grid. */
export function challengeTarget(s,id){const c=CHALLENGES[id];if(!c)return null;const d=Math.round(s.distance*c.dd*100)/100,m=Math.round(s.mass*c.dm*100)/100;if(d<1||d>10||m<1||m>10||!onGrid(d)||!onGrid(m))return null;return {distance:d,mass:m};}
/** Generic target for any model's challenge: {a, b} absolute values, or null off-scale/off-grid. */
export function modelTarget(s,id){const m=modelOf(s),c=m.challenges[id];if(!c)return null;
 if(experimentOf(s)==='gravity'){const t=challengeTarget(s,id);return t?{a:t.mass,b:t.distance}:null;}
 const fa=c.fa??c.dm??1,fb=c.fb??c.dd??1;
 const a=Math.round(s[m.a.key]*fa*100)/100,b=Math.round(s[m.b.key]*fb*100)/100;
 if(a<1||a>10||b<1||b>10||!onGrid(a)||!onGrid(b))return null;return {a,b};}
/** Expected reading multiplier for a challenge: fa^pa * fb^pb. */
export function lawFactor(expId,chId){const m=MODELS[expId],c=m?.challenges[chId];if(!c)return null;
 if(expId==='gravity')return (c.dm**m.pa)*(c.dd**m.pb);
 return (c.fa**m.pa)*(c.fb**m.pb);}
export const clamp=(x,a,b)=>Math.min(b,Math.max(a,x));
export const challengeOf=s=>{const e=experimentOf(s);return e==='gravity'?(s.challenge||'double'):(s.modelChallenges?.[e]||Object.keys(MODELS[e].challenges)[0]);};
export function reduceLab(state,event){const s=structuredClone(state),v=Number(event.payload?.value),exp=experimentOf(s),m=MODELS[exp];
 switch(event.type){
  case 'SET_MASS':if(Number.isFinite(v))s.mass=clamp(Math.round(v*10)/10,1,10);break;
  case 'SET_DISTANCE':if(Number.isFinite(v))s.distance=clamp(Math.round(v*10)/10,1,10);break;
  case 'SET_GRAVITY':if(Number.isFinite(v))s.gravity=clamp(Math.round(v*10)/10,1,10);break;
  case 'SET_LENGTH':if(Number.isFinite(v))s.length=clamp(Math.round(v*10)/10,1,10);break;
  case 'SET_STIFFNESS':if(Number.isFinite(v))s.stiffness=clamp(Math.round(v*10)/10,1,10);break;
  case 'SET_STRETCH':if(Number.isFinite(v))s.stretch=clamp(Math.round(v*10)/10,1,10);break;
  case 'NUDGE':if(Number.isFinite(v)){const k=m.b.key;s[k]=clamp(Math.round(((s[k]??DEFAULTS[exp][k])+v)*10)/10,1,10);}break;
  case 'SET_EXPERIMENT':if(MODELS[event.payload?.id]&&event.payload.id!==exp){const id=event.payload.id,d=DEFAULTS[id];s.experiment=id;s.prediction=null;
   if(!Number.isFinite(s[MODELS[id].a.key]))s[MODELS[id].a.key]=d[MODELS[id].a.key];
   if(!Number.isFinite(s[MODELS[id].b.key]))s[MODELS[id].b.key]=d[MODELS[id].b.key];
   s.message=`Switched to the ${MODELS[id].label} experiment. ${MODELS[id].lawText}.`;return s;}break;
  case 'RECORD':{const rd=Math.round(readingOf(s)*1000)/1000;
   const row=exp==='gravity'?{mass:s.mass,distance:s.distance,[m.readingKey]:rd}:{experiment:exp,[m.a.key]:s[m.a.key],[m.b.key]:s[m.b.key],[m.readingKey]:rd};
   s.log=[...(s.log||[]),row].slice(-8);
   const p=s.prediction;
   if(p){const pe=p.experiment||'gravity';
    if(pe==='gravity'){if((p.targetMass??p.mass)===s.mass&&p.target===s.distance){s.results=[...(s.results||[]),scorePrediction(p,signal(s))].slice(-5);s.prediction=null;}}
    else if(exp===pe&&s[m.a.key]===p.targetA&&s[m.b.key]===p.target){s.results=[...(s.results||[]),scorePrediction(p,rd)].slice(-5);s.prediction=null;}}
   break;}
  case 'CLEAR_LOG':s.log=[];s.prediction=null;s.results=[];break;
  case 'SET_CHALLENGE':{const id=event.payload?.id,cur=challengeOf(s);
   if(exp==='gravity'){if(CHALLENGES[id]&&id!==cur){s.challenge=id;s.prediction=null;}}
   else if(m.challenges[id]&&id!==cur){s.modelChallenges={...(s.modelChallenges||{}),[exp]:id};s.prediction=null;}
   break;}
  case 'PREDICT':{const id=m.challenges[event.payload?.challenge]?event.payload.challenge:challengeOf(s);
   if(exp==='gravity'){const t=challengeTarget(s,id);if(Number.isFinite(v)&&v>=0&&v<=1000&&t)s.prediction={challenge:id,mass:s.mass,from:s.distance,target:t.distance,targetMass:t.mass,baseSignal:Math.round(signal(s)*1000)/1000,guess:v,reason:String(event.payload?.reason||'').trim().slice(0,300)};}
   else{const t=modelTarget(s,id);if(Number.isFinite(v)&&v>=0&&v<=1000&&t)s.prediction={challenge:id,experiment:exp,av:s[m.a.key],from:s[m.b.key],target:t.b,targetA:t.a,baseSignal:Math.round(readingOf(s)*1000)/1000,guess:v,reason:String(event.payload?.reason||'').trim().slice(0,300)};}
   break;}
  case 'SET_MODE':if(['gravity','radiation'].includes(event.payload?.mode))s.mode=event.payload.mode;break;
 }
 if(event.type==='SET_EXPERIMENT')return s;
 const rd=readingOf(s);
 s.message=event.type==='RECORD'?`Recorded measurement ${s.log.length}: ${m.readingKey} ${rd.toFixed(2)} at ${m.a.label.toLowerCase()} ${(s[m.a.key]??0).toFixed(1)}, ${m.b.label.toLowerCase()} ${(s[m.b.key]??0).toFixed(1)}.`:`At ${m.a.label.toLowerCase()} ${(s[m.a.key]??0).toFixed(1)} and ${m.b.label.toLowerCase()} ${(s[m.b.key]??0).toFixed(1)}, relative ${m.readingKey} = ${rd.toFixed(2)}.`;
 return s;
}
/** Ratio check for two gravity measurements at equal mass: doubling distance should give 1/4 signal. */
export function inverseSquareCheck(a,b){if(!a||!b||a.mass!==b.mass||a.distance===b.distance||!a.signal)return null;const expected=(a.distance/b.distance)**2,actual=b.signal/a.signal;return {expected,actual,ok:Math.abs(actual-expected)<=0.02*expected+0.002};}
/** Generic ratio check for two rows of one model at equal a-control. Returns null across experiments or when a differs. */
export function rowCheck(prev,row){if(!prev||!row)return null;
 const ea=prev.experiment||'gravity',eb=row.experiment||'gravity';if(ea!==eb)return null;
 if(ea==='gravity')return inverseSquareCheck(prev,row);
 const m=MODELS[ea];if(!m)return null;
 if(prev[m.a.key]!==row[m.a.key]||prev[m.b.key]===row[m.b.key]||!prev[m.readingKey])return null;
 const expected=(row[m.b.key]/prev[m.b.key])**m.pb,actual=row[m.readingKey]/prev[m.readingKey];
 return {expected,actual,ok:Math.abs(actual-expected)<=0.02*expected+0.002};}
export const signal=s=>s.mass/(s.distance*s.distance);

/** Compare a locked guess with the measured reading. Relative error is a teaching score, not a statistical test. */
export function scorePrediction(p,actual){const err=actual===0?null:Math.abs(p.guess-actual)/actual;const r={guess:p.guess,actual:Math.round(actual*1000)/1000,errorPct:err===null?null:Math.round(err*100),close:err!==null&&err<=0.1};
 if(p.experiment&&p.experiment!=='gravity'){r.experiment=p.experiment;r.av=p.av;r.target=p.target;r.targetA=p.targetA;}
 else{r.mass=p.mass;r.target=p.target;}
 if(p.challenge){r.challenge=p.challenge;r.targetMass=p.targetMass;r.baseSignal=p.baseSignal;r.from=p.from;r.reason=p.reason||'';}return r;}
/** Plain facts and a law-based explanation for one scored test. Only states what the numbers show. */
export function explainResult(r){if(!r||!r.challenge||!r.baseSignal)return null;
 const exp=r.experiment||'gravity',m=MODELS[exp];
 if(exp==='gravity'){const c=CHALLENGES[r.challenge];if(!c)return null;const b=r.baseSignal,f=x=>(x/b),fmt=x=>Number.isInteger(x*100)||Math.abs(x*100-Math.round(x*100))<1e-9?String(+x.toFixed(2)):x.toFixed(2);
  const expected=Math.round(b*c.dm/(c.dd*c.dd)*1000)/1000,notes=[];
  if(r.challenge==='mass')notes.push(`In this model the signal grows in direct proportion to source mass, so ×${c.dm} mass gives ×${c.dm} signal.`);
  else notes.push(`In this model the signal falls with the square of distance, so ×${c.dd} distance gives ×${fmt(1/(c.dd*c.dd))} signal.`);
  if(r.challenge!=='mass'){const lin=b/c.dd;if(lin!==expected&&Math.abs(r.guess-lin)/lin<=0.1)notes.push(`Your number is close to ${lin.toFixed(3)}, which is what a 1/distance rule would give. This model uses 1/distance squared.`);}
  if(Math.abs(r.guess-b)/b<=0.05&&Math.abs(r.actual-b)/b>0.05)notes.push('Your guess is close to the starting signal, so you expected little or no change.');
  return {experiment:exp,base:b,guess:r.guess,guessFactor:f(r.guess),actual:r.actual,actualFactor:f(r.actual),lawFactor:c.dm/(c.dd*c.dd),notes,label:c.label,reason:r.reason||''};}
 const c=m.challenges[r.challenge];if(!c)return null;const b=r.baseSignal,f=x=>(x/b);
 const fa=c.fa,fb=c.fb,law=(fa**m.pa)*(fb**m.pb),expected=Math.round(b*law*1000)/1000,notes=[],fmt=x=>+x.toFixed(3);
 const part=[];if(fb!==1)part.push(`×${fb} ${m.b.label.toLowerCase()}`);if(fa!==1)part.push(`×${fa} ${m.a.label.toLowerCase()}`);
 notes.push(`In this model the reading follows ${m.lawText}, so ${part.join(' and ')} gives ×${fmt(law)} ${m.readingKey}.`);
 if(fb!==1&&m.pb!==1){const lin=b*fb;if(Math.abs(law-fb)>1e-9&&Math.abs(r.guess-lin)/lin<=0.1)notes.push(`Your number is close to ${lin.toFixed(3)}, which is what direct proportion to ${m.b.label.toLowerCase()} would give. This model scales as ${m.b.label.toLowerCase()}^${m.pb}.`);}
 if(fb!==1&&m.pb!==2){const sq=b*fb*fb;if(Math.abs(law-fb*fb)>1e-9&&Math.abs(r.guess-sq)/sq<=0.1)notes.push(`Your number is close to ${sq.toFixed(3)}, which is what a square law would give. This model scales as ${m.b.label.toLowerCase()}^${m.pb}.`);}
 if(Math.abs(r.guess-b)/b<=0.05&&Math.abs(r.actual-b)/b>0.05)notes.push('Your guess is close to the starting reading, so you expected little or no change.');
 return {experiment:exp,base:b,guess:r.guess,guessFactor:f(r.guess),actual:r.actual,actualFactor:f(r.actual),lawFactor:law,notes,label:c.label,reason:r.reason||''};}
