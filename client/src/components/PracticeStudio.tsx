import { useEffect, useRef, useState } from 'react';
import { ArrowRight, Check, Headphones, X, RotateCcw, Mic, BookOpen } from 'lucide-react';
import { useTranslation } from '../modules/i18n/languageStore';
import { useAuthStore } from '../modules/auth/authStore';
import { useConversationStore } from '../modules/conversation/conversationStore';
import { legacyAvailable, usePathStore } from '../modules/curriculum/pathStore';
import { useSprintStore, recoverSprint, canRecoverSprint } from '../modules/sprint/sprintStore';
import { localDay, shiftDay } from '../modules/curriculum/practiceLedger';
import { scenes } from '../modules/curriculum/scenes';
import { buildPersonalizedPathSections, type PathLessonNode } from '../modules/curriculum/pathCurriculum';
import { InlineLessonOralCoach, type LessonOralEvaluationResult } from './InlineLessonOralCoach';
import '../styles/studio.css';

const key = (i: number) => 'studio:'+scenes[i].id;
export function StudioButton({primary=false}: {primary?: boolean}) {
  const {isEs} = useTranslation();
  const busy = useConversationStore(s => ['connected','connecting','requesting_token'].includes(s.status));
  return <button type="button" className={'ti-open '+(primary?'ti-primary':'')} disabled={busy}
    onClick={() => window.dispatchEvent(new Event('ti:practice'))}>
    <BookOpen size={17}/>{busy ? (isEs?'Sesión activa':'Session in progress') :
      primary ? (isEs?'Practicar ahora':'Practice now') : (isEs?'Práctica':'Practice')}
  </button>;
}

function streakLabel(days:number,es:boolean) {
  return es ? (days===1?'1 día de racha':days+' días de racha') : days+' day streak';
}
export function StudySummary({lesson,completed,total,launch,review}:{
  lesson:PathLessonNode;completed:number;total:number;launch:()=>void;review?:()=>void
}) {
  const {isEs} = useTranslation();
  const {totalPathXp, streakDays, reviews} = usePathStore();
  const sprintXp = useSprintStore(s=>s.totalXp);
  const due = scenes.filter((_,i) => reviews[key(i)]?.due <= localDay()).length;
  return <section className="ti-summary">
    <div className="ti-next"><small>{lesson.cefrBand} · {isEs?'SEMANA':'WEEK'} {lesson.weekNumber} / {isEs?lesson.dayLabelEs:lesson.dayLabelEn}</small>
      <h2>{isEs?lesson.titleEs:lesson.titleEn}</h2>
      <p>{isEs?lesson.subtitleEs:lesson.subtitleEn}</p>
      <button className="ti-open ti-primary" onClick={launch}>{completed===total?(isEs?'Repetir':'Replay'):(isEs?'Continuar':'Continue')} · {lesson.durationMin} min <ArrowRight size={16}/></button>
    </div>
    <div className="ti-track"><small>{isEs?'LECCIONES DE HOY':'TODAY’S LESSONS'} · {completed}/{total}</small>
      <progress aria-label={isEs?'Lecciones':'Lessons'} max={total||1} value={completed}/>
      <span>{totalPathXp+sprintXp} XP · {streakLabel(streakDays,isEs)}</span>
      {review && <button className="ti-open" onClick={review}><RotateCcw size={16}/>{isEs?'Repasar lección':'Review lesson'}</button>}
      <StudioButton/>{due>0&&<span>{isEs?'Situaciones para repasar':'Situations due'} · {due}</span>}
    </div>
  </section>;
}

export function PracticeStudio() {
  const identity = useAuthStore(s=>s.user?.id);
  const [visible,setVisible] = useState(false);
  const opener = useRef<HTMLElement|null>(null);
  useEffect(()=>{
    function open(){ opener.current=document.activeElement as HTMLElement; setVisible(true); }
    window.addEventListener('ti:practice',open);
    setVisible(false);
    return ()=>window.removeEventListener('ti:practice',open);
  },[identity]);
  return visible ? <StudioSession key={identity} close={()=>{setVisible(false); requestAnimationFrame(()=>opener.current?.focus({preventScroll:true}))}}/> : null;
}

function StudioSession({close}:{close:()=>void}) {
  const {isEs} = useTranslation();
  const t = (es:string,en:string)=>isEs?es:en;
  const path = usePathStore();
  const dialog = useRef<HTMLDialogElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const [step,go] = useState<'home'|'choose'|'transfer'|'voice'|'model'|'done'>('home');
  const [index,select] = useState(0);
  const [choice,answer] = useState('');
  const [draft,write] = useState('');
  const [earned,award] = useState(0);
  const [evaluation,evaluate] = useState<LessonOralEvaluationResult|null>(null);
  const [helped,help] = useState(false);
  const [restore,askRestore] = useState(false);
  const [importing,confirmImport] = useState(false);
  const [base] = useState(()=>buildPersonalizedPathSections({primaryGoal:'daily-fluency'})[0].units[0].nodes[0]);
  const scene = scenes[index];
  const today = localDay();
  const due = (i:number)=>path.reviews[key(i)]?.due <= today;
  const order = scenes.map((_,i)=>i).sort((a,b)=>Number(due(b))-Number(due(a)) ||
    Number(!!path.reviews[key(a)])-Number(!!path.reviews[key(b)]));
  const current = path.reviews[key(index)];
  const next = order.find(i=>i!==index && (due(i)||!path.reviews[key(i)]));
  useEffect(()=>{
    const el=dialog.current!;
    el.showModal();
    const old=document.body.style.overflow;
    document.body.style.overflow='hidden';
    return ()=>{el.close(); document.body.style.overflow=old};
  },[]);
  useEffect(()=>{title.current?.focus(); dialog.current?.scrollTo(0,0)},[step,index]);
  function begin(i:number){
    select(i); answer(''); write(''); evaluate(null); help(false);
    go(due(i)?'transfer':'choose');
  }
  function finish(independent:boolean){
    award(path.practiceDone(key(index),independent && !helped));
    go('done');
  }
  const lesson:PathLessonNode = {...base,id:key(index),titleEs:scene.es,titleEn:scene.en,
    cefrBand:scene.level, targetGrammar:[scene.grammar],targetVocabulary:[...scene.words],
    exercises:[{id:key(index)+'-voice',type:'speaking_recast',promptEs:scene.transfer,promptEn:scene.transfer,
      explanationEs:scene.why,explanationEn:scene.whyEn,speakingTargetPhrases:[...scene.words],audioText:scene.example}]};
  const options = index%2 ? [scene.reply,scene.distractor] : [scene.distractor,scene.reply];
  const heading = step==='home'?t('¿Qué quieres decir hoy?','What would you like to say?'):
    step==='done'?t('Práctica terminada','Practice complete'):t(scene.es,scene.en);
  return <dialog ref={dialog} className="ti-studio" aria-labelledby="ti-title" onCancel={close} data-lenis-prevent="">
    <header>
      <div><small>{step==='home'?'TEACHER IVAN  /  '+t('PRÁCTICA','PRACTICE'):scene.level+'  /  '+t('CONVERSACIÓN','CONVERSATION')}</small>
      <h2 tabIndex={-1} id="ti-title" ref={title}>{heading}</h2></div>
      <button type="button" aria-label={t('Cerrar','Close')} onClick={close}><X/></button>
    </header>
    <div className="ti-body">
      {step==='home' ? <>
        <div className="ti-stats">
<strong>{path.totalPathXp} XP · {t('ruta','path')}</strong>
          <span>{streakLabel(path.streakDays,isEs)}</span>
          <span>{scenes.filter((_,i)=>path.reviews[key(i)]).length} / 5 {t('situaciones','situations')}</span></div>
        <div className="ti-days" aria-label={t('Últimos siete días','Past seven days')}>
          {Array.from({length:7},(_,i)=>{
            const day=shiftDay(today,i-6);
            const studied=path.studyDays.includes(day);
            return <span key={day} data-active={studied} aria-label={day+' '+(studied?t('con práctica','studied'):t('sin práctica','no practice'))}>
              {new Date(day+'T12:00:00').toLocaleDateString(isEs?'es-BO':'en-US',{weekday:'short'})}
              <b>{studied?<Check size={16}/>:day.slice(-2)}</b>
            </span>;
          })}
        </div>
        <p>{t('Elige una situación. Puedes ensayar por escrito o hablar con tu tutor.','Choose a situation. You can rehearse in writing or speak to your tutor.')}</p>
        {order.map(i=><button className="ti-scene" key={i} onClick={()=>begin(i)}>
          <b>{scenes[i].level}</b><span>{t(scenes[i].es,scenes[i].en)}
          {path.reviews[key(i)] && <small>{due(i)?t('Repasar hoy','Review today'):t('Repaso · ','Review · ')+path.reviews[key(i)].due}</small>}</span>
          {due(i)?<RotateCcw size={19}/>:<ArrowRight size={19}/>}</button>)}
        <p className="ti-note">{t('El progreso se guarda en este navegador.','Progress is saved in this browser.')}</p>
        {canRecoverSprint() && (restore ? <>
          <p>{t('Solo si son tuyos, recupera el plan semanal, las respuestas escritas y los puntos de este navegador. Esta copia se asociará al perfil actual.','Only recover the weekly plan, writing and points if they are yours. This copy will be linked to the current profile.')}</p>
          <button onClick={()=>{recoverSprint();askRestore(false)}}>{t('Es mi plan, recuperar','Recover my plan')}</button>
        </> : <button onClick={()=>askRestore(true)}>{t('Recuperar plan semanal anterior','Recover previous weekly plan')}</button>)}
        {legacyAvailable() && (importing?<><p>{t('Importa solo si la ruta anterior de este navegador es tuya. Se conservarán los puntos y la ruta original. La racha usa solo los días registrados aquí.','Import only if the previous path on this browser is yours. Points and the original path are preserved. Only tracked study days count toward your streak.')}</p>
          <button onClick={()=>path.importLegacy()}>{t('Es mi progreso, importar','Import my progress')}</button></>:
          <button onClick={()=>confirmImport(true)}>{t('Recuperar progreso anterior','Recover previous progress')}</button>)}
      </>:<>
        <progress className="ti-meter" aria-label={t('Paso','Step')} max="3" value={step==='choose'?1:step==='done'?3:2}/>
        {step==='choose' && <>
          <p>{t('Elige una respuesta que tenga sentido.','Choose a reply that fits.')}</p>
          <blockquote lang="en">{scene.cue}</blockquote>
          {options.map(option=><button key={option} lang="en" className="ti-scene" aria-pressed={choice===option}
            onClick={()=>{answer(option); if(option!==scene.reply)help(true)}}>{option}{choice===option&&<Check/>}</button>)}
          <div role="status">{choice && <p>{choice===scene.reply?t('Bien. ','Correct. '):t('Prueba otra vez. ','Try again. ')}{t(scene.why,scene.whyEn)}</p>}</div>
          <button className="ti-primary" disabled={choice!==scene.reply} onClick={()=>go('transfer')}>{t('Cambiar de situación','Try another situation')}<ArrowRight/></button>
        </>}
        {step==='transfer' && <>
          <p>{t('Responde en inglés con tus propias palabras.','Answer in English in your own words.')}</p>
          <blockquote lang="en">{scene.transfer}</blockquote>
          <button className="ti-primary" onClick={()=>go('voice')}><Mic/>{t('Ensayar con el tutor','Practice with the tutor')}</button>
          <label htmlFor="ti-answer">{t('O escribe tu respuesta para compararla con un ejemplo.','Or write a reply to compare with an example.')}</label>
          <textarea lang="en" id="ti-answer" maxLength={400} value={draft} onChange={e=>write(e.target.value)}/>
          <button disabled={draft.trim().split(/\s+/).length<2} onClick={()=>go('model')}>{t('Comparar mi respuesta','Compare my answer')}</button>
        </>}
        {step==='voice' && <>
          <blockquote lang="en">{scene.transfer}</blockquote>
          <InlineLessonOralCoach lesson={lesson} exercise={lesson.exercises[0]} evaluation={evaluation}
            onEvaluated={evaluate} onRetry={()=>{evaluate(null);help(true)}} onContinue={()=>finish((evaluation?.overallScore??0)>=80)}/>
          <button className="ti-back" onClick={()=>{evaluate(null);go('transfer')}}>{t('Volver a la respuesta escrita','Return to writing')}</button>
        </>}
        {step==='model' && <>
          <p>{t('Tu respuesta','Your answer')}</p><blockquote lang="en">{draft}</blockquote>
          <p>{t('Una forma de decirlo','One way to say it')}</p><blockquote lang="en">{scene.example}</blockquote>
          <p>{t('Autoevaluación escrita. ¿Comunicaste la misma intención con tus palabras?','Written self-assessment. Did you express the same intention in your own words?')}</p>
          <button className="ti-primary" onClick={()=>finish(true)}>{t('Sí, sin ayuda','Yes, unaided')}</button>
          <button onClick={()=>finish(false)}>{t('Necesito repasarlo','I need more practice')}</button>
          <button onClick={()=>{help(true);evaluate(null);go('transfer')}}>{t('Intentar otra vez','Try again')}</button>
        </>}
        {step==='done' && <div role="status" className="ti-result">
          <Check size={36}/><h3>{earned?'+'+earned+' XP':t('Práctica extra','Extra practice')}</h3>
          <p>{evaluation?t('Evaluación del tutor','Tutor evaluation'):t('Autoevaluación escrita','Written self-assessment')}</p>
          <p>{t('Próximo repaso','Next review')} · {current?.due}</p>
          {next!==undefined&&<button className="ti-primary" onClick={()=>begin(next)}>{t(scenes[next].es,scenes[next].en)}<ArrowRight/></button>}
        </div>}
        <button className="ti-back" onClick={()=>go('home')}><Headphones size={17}/>{t('Todas las situaciones','All situations')}</button>
      </>}
    </div>
  </dialog>;
}
