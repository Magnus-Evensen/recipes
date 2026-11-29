import { recipeImageUrl } from '../lib/recipeImages.mjs';
import { ArrowRight, ArrowLeft, ArrowUp, ArrowDown, RotateCw } from 'lucide-react';
import { useEffect, useId, useMemo, useRef, useState, type ReactNode, type CSSProperties, type MouseEvent } from 'react';
import { geoEqualEarth, geoOrthographic, geoPath, geoGraticule10, geoCentroid } from 'd3-geo';
import { ComposableMap, ZoomableGroup } from 'react-simple-maps';
import { easeGlobeCamera, globeTarget, globeCameraForLocation, spinGlobeCamera } from '../lib/globeMotion.mjs';
import { navigate } from 'astro:transitions/client';

type Cuisine = { slug: string; label: string; parent?: string | null };
type Recipe = { id:string; title:string; cuisine:string; image:string|null; minutes:number|null; marinade:number; servings:number|null };
type Camera = { coordinates: [number,number]; zoom: number };
type Props = {
  recipes: Recipe[]; cuisines: Cuisine[]; countries: any[]; regions: any[]; basePath: string;
  finish?: 'flat'|'shaded'; hero?: boolean; heroTitle?: ReactNode;
  view: 'equalEarth' | 'globe'; onViewChange: (view: 'equalEarth' | 'globe') => void;
  placement: 'inside' | 'above' | 'below' | 'hidden'; motion: boolean;
  status: 'live' | 'loading' | 'offline'; retry: () => void;
  onRecipePick?: (event: MouseEvent<HTMLAnchorElement>, id: string) => void;
  hint: (id: string, text: string) => ReactNode;
};
const CAMERA_KEY = 'recipes:atlas-study:v2';
type GlobeCamera = { rotation: [number,number]; zoom: number };
const GLOBE_INITIAL: GlobeCamera = { rotation: [-15,-20], zoom: 1 };
const INITIAL: Camera = { coordinates: [0,0], zoom: 1 };
const TITLE_INK_MS = 160;
const TITLE_STAGGER_MS = 40;

// Reveal ink in the existing typeface, keeping natural word widths and wrapping.
function CuisineTitle({ title }: { title: string }) {
  let letterIndex=0;
  const letterCount=Array.from(title.replaceAll(' ','')).length;
  return <span aria-hidden="true" style={{'--ha-ink-duration':`${TITLE_INK_MS}ms`} as CSSProperties}>{title.split(' ').map((word,index)=><span key={index}>
    {index>0?' ':null}<span className="ha-title-word"><span className="ha-title-size">{word}</span>
      <svg className="ha-title-ink" aria-hidden="true"><text dominantBaseline="text-before-edge">{Array.from(word).map((letter,i)=>{
        const position=letterIndex++;
        return <tspan key={i} data-last-letter={position===letterCount-1} style={{'--ha-letter-delay':`${TITLE_STAGGER_MS*position/Math.max(1,letterCount-1)}ms`} as CSSProperties}>{letter}</tspan>;
      })}</text></svg>
    </span>
  </span>)}</span>;
}

export function HomeAtlas({ hero=false, heroTitle, finish='shaded', view, onViewChange, recipes, cuisines, countries, regions, basePath, placement, motion, status, retry, hint, onRecipePick }: Props) {
  const globe=view==='globe';
  const [isMobile,setIsMobile]=useState(false);
  const useSidePanel=globe&&!isMobile;
  const shaded=finish==='shaded';
  const shadeId=useId().replace(/:/g,'')+'-globe-shade';
  const [interrupted,setInterrupted]=useState(false);
  const interruptedRef=useRef(false);
  const [reducedMotion,setReducedMotion]=useState(true);
  const [inView,setInView]=useState(false);
  const [pageVisible,setPageVisible]=useState(true);
  const autoFrame=useRef(0);
  const dragTarget=useRef<GlobeCamera>(GLOBE_INITIAL);
  const [globeCamera,setGlobeCamera]=useState<GlobeCamera>(GLOBE_INITIAL);
  const globeRef=useRef(globeCamera);globeRef.current=globeCamera;
  const drag=useRef<{id:number;x:number;y:number;camera:GlobeCamera;moved:boolean}|null>(null);
  const dragged=useRef(false);
  const globeFrame=useRef(0);
  const [spinning,setSpinning]=useState(false);
  const spinActive=useRef(false);
  const spinButton=useRef<HTMLButtonElement>(null);
  const spinLandingTimer=useRef<ReturnType<typeof setTimeout>|undefined>(undefined);
  const [mode,setMode] = useState<'country' | 'region'>('country');
  const modeRef=useRef(mode);modeRef.current=mode;
  const [panelSlug,setPanelSlug]=useState<string|null>(null);
  const [panelContentSlug,setPanelContentSlug]=useState<string|null>(null);
  const [panelPhase,setPanelPhase]=useState<'leaving'|'leaving-drawing'|'drawing'|'ready'>('ready');
  const [panelSequence,setPanelSequence]=useState(0);
  const displayedPanelSlug=useRef(panelContentSlug);displayedPanelSlug.current=panelContentSlug;
  const panelWasOpen=useRef(false);
  const panelElement=useRef<HTMLElement>(null);
  const panelHeading=useRef<HTMLHeadingElement>(null);
  const panelOpener=useRef<HTMLElement|SVGElement|null>(null);
  const [selected,setSelected] = useState('italian');
  const [hovered,setHovered] = useState<string | null>(null);
  const [camera,setCamera] = useState<Camera>(INITIAL);
  const [size,setSize] = useState({ width:1280, height:610 });
  const [indexHeight,setIndexHeight]=useState(0);
  const indexElement=useRef<HTMLDivElement>(null);
  const [ready,setReady] = useState(false);
  const [expanded,setExpanded] = useState(false);
  const [notice,setNotice] = useState('');
  const surface = useRef<HTMLDivElement>(null);
  const section = useRef<HTMLElement>(null);
  const frame = useRef(0);
  const cameraRef = useRef(camera);
  cameraRef.current = camera;
  const counts = useMemo(() => {
    const result: Record<string,number> = {};
    for (const recipe of recipes) {
      result[recipe.cuisine] = (result[recipe.cuisine] ?? 0)+1;
      const parent = cuisines.find(c=>c.slug===recipe.cuisine)?.parent;
      if (parent) result[parent] = (result[parent] ?? 0)+1;
    }
    return result;
  },[recipes,cuisines]);
  const available = cuisines.filter(c=>(mode==='country'?!!c.parent:!c.parent) && counts[c.slug]);
  const spinCountries=useMemo(()=>countries.filter(f=>counts[f.properties.slug]&&cuisines.some(c=>c.slug===f.properties.slug&&c.parent)),[countries,cuisines,counts]);
  const label = (slug: string) => cuisines.find(c=>c.slug===slug)?.label ?? slug;
  const base = useMemo(()=>({type:'FeatureCollection' as const,features:countries.filter(f=>String(f.id)!=='010')}),[countries]);
  const flatProjection = useMemo(()=>geoEqualEarth().fitExtent([[size.width<600?12:35,36],[size.width-(size.width<600?12:35),Math.max(130,size.height-(placement==='inside'?100:45))]],base as any),[size,placement,base]);
  const radius=hero?Math.max(8,Math.min(size.width/2-24,(size.height-100-indexHeight)/2)):Math.max(50,Math.min(size.width/2-18,(size.height-(placement==='inside'?120:30))/2-18));
  const globeY=hero?Math.max(12,(size.height-68-indexHeight)/2):(size.height-(placement==='inside'?100:0))/2;
  const sphereRadius=radius*globeCamera.zoom;
  const panelWidth=Math.min(360,Math.max(290,size.width*.28));
  const panelScale=Math.max(.1,Math.min(1,(size.width-panelWidth-40)/(radius*2)));
  const projection=useMemo(()=>globe?geoOrthographic().rotate([...globeCamera.rotation,0]).translate([size.width/2,globeY]).scale(radius*globeCamera.zoom).clipAngle(90):flatProjection,[globe,globeCamera,size,placement,radius,flatProjection,hero,globeY]);
  const shapes = useMemo(()=>(mode==='country'?countries:regions).filter(f=>globe||(mode==='country'?String(f.id)!=='010':f.properties.polar!==true)).map((f:any,i:number)=>({...f,key:`${mode}-${i}`,path:geoPath(projection)(f) ?? ''})),[mode,countries,regions,projection,globe]);
  const grid = useMemo(()=>geoPath(projection)(geoGraticule10()) ?? '',[projection]);
  const center = flatProjection.invert!([size.width/2,size.height/2])!;
  const mapCenter: [number,number] = [center[0]+camera.coordinates[0],center[1]+camera.coordinates[1]];
  const focusSlug = hovered ?? selected;
  const focusRecipes = recipes.filter(r=>r.cuisine===focusSlug || (mode==='region' && cuisines.find(c=>c.slug===r.cuisine)?.parent===focusSlug));

  const panelRecipes=recipes.filter(r=>r.cuisine===panelContentSlug||cuisines.find(c=>c.slug===r.cuisine)?.parent===panelContentSlug);
  const panelOpen=useSidePanel&&panelSlug!==null&&status==='live';

  useEffect(()=>{
    try {
      const saved=JSON.parse(sessionStorage.getItem(CAMERA_KEY)??'null');
      if(saved){
        if(saved.interrupted===true){interruptedRef.current=true;setInterrupted(true);}
        if(Array.isArray(saved.globe?.rotation)&&saved.globe.rotation.length===2&&saved.globe.rotation.every(Number.isFinite)&&Number.isFinite(saved.globe.zoom))setGlobeCamera(globeTarget(saved.globe.rotation,saved.globe.zoom));
        if(cuisines.some(c=>c.slug===saved.panelSlug))setPanelSlug(saved.panelSlug);
        if(saved.mode==='region')setMode('region');
        if(cuisines.some(c=>c.slug===saved.selected))setSelected(saved.selected);
        if(Array.isArray(saved.camera?.coordinates) && saved.camera.coordinates.length===2 && saved.camera.coordinates.every(Number.isFinite) && Number.isFinite(saved.camera.zoom))setCamera({coordinates:saved.camera.coordinates,zoom:Math.max(1,Math.min(6,saved.camera.zoom))});
      }
    } catch {}
    const mobile=matchMedia('(max-width:760px)');
    const updateViewport=()=>{setIsMobile(mobile.matches);if(mobile.matches)setPanelSlug(null);};
    updateViewport();mobile.addEventListener('change',updateViewport);
    const preference=matchMedia('(prefers-reduced-motion: reduce)');
    const updateMotion=()=>setReducedMotion(preference.matches);updateMotion();preference.addEventListener('change',updateMotion);
    const visibility=()=>setPageVisible(!document.hidden);visibility();document.addEventListener('visibilitychange',visibility);
    const visibilityObserver=new IntersectionObserver(entries=>setInView(entries[0].isIntersecting),{threshold:.05});
    if(surface.current)visibilityObserver.observe(surface.current);
    setReady(true);
    const observer=new ResizeObserver(entries=>{const {width,height}=entries[0].contentRect;if(width>0&&height>0)setSize({width:Math.round(width),height:Math.round(height)});});
    if(surface.current)observer.observe(surface.current);
    const fullscreen=()=>setExpanded(document.fullscreenElement===section.current);
    document.addEventListener('fullscreenchange',fullscreen);
    return ()=>{mobile.removeEventListener('change',updateViewport);preference.removeEventListener('change',updateMotion);document.removeEventListener('visibilitychange',visibility);visibilityObserver.disconnect();cancelAnimationFrame(autoFrame.current);observer.disconnect();cancelAnimationFrame(frame.current);cancelAnimationFrame(globeFrame.current);clearTimeout(spinLandingTimer.current);spinActive.current=false;document.removeEventListener('fullscreenchange',fullscreen);};
  },[]);
  useEffect(()=>{
    if(!ready)return;
    const timer=setTimeout(()=>{try {sessionStorage.setItem(CAMERA_KEY,JSON.stringify({mode,selected,camera,globe:globeCamera,interrupted,panelSlug}));}catch{}},150);
    return ()=>clearTimeout(timer);
  },[ready,mode,selected,camera,globeCamera,interrupted,panelSlug]);

  useEffect(()=>{
    if(!hero||placement!=='inside'){setIndexHeight(0);return;}
    const observer=new ResizeObserver(entries=>setIndexHeight(Math.ceil(entries[0].target.getBoundingClientRect().height)+8));
    if(indexElement.current)observer.observe(indexElement.current);
    return ()=>observer.disconnect();
  },[hero,placement,mode]);
  const autoRotating=ready&&hero&&globe&&motion&&!reducedMotion&&!interrupted&&inView&&pageVisible&&status==='live';
  useEffect(()=>{
    if(!autoRotating)return;
    let previous=performance.now();
    const tick=(now:number)=>{
      if(interruptedRef.current)return;
      const elapsed=Math.min(50,now-previous);previous=now;
      const c=globeRef.current;
      commitGlobe(globeTarget([c.rotation[0]+elapsed*.002,c.rotation[1]],c.zoom));
      autoFrame.current=requestAnimationFrame(tick);
    };
    autoFrame.current=requestAnimationFrame(tick);
    return ()=>cancelAnimationFrame(autoFrame.current);
  },[autoRotating]);
  function commitGlobe(next:GlobeCamera){globeRef.current=next;setGlobeCamera(next);}
  function cancelGlobeMotion(){
    cancelAnimationFrame(globeFrame.current);globeFrame.current=0;
    clearTimeout(spinLandingTimer.current);spinLandingTimer.current=undefined;
    spinActive.current=false;setSpinning(false);
  }
  function stopRotation(){
    if(!globe)return;
    interruptedRef.current=true;setInterrupted(true);cancelAnimationFrame(autoFrame.current);
    try{sessionStorage.setItem(CAMERA_KEY,JSON.stringify({mode,selected,camera:cameraRef.current,globe:globeRef.current,interrupted:true,panelSlug}));}catch{}
  }
  function followDrag(target:GlobeCamera){
    dragTarget.current=target;
    if(!motion||reducedMotion){commitGlobe(target);return;}
    if(globeFrame.current)return;
    let previous=performance.now();
    const tick=(now:number)=>{
      const next=easeGlobeCamera(globeRef.current,dragTarget.current,Math.min(50,now-previous));previous=now;
      commitGlobe(next);
      globeFrame.current=next===dragTarget.current?0:requestAnimationFrame(tick);
    };
    globeFrame.current=requestAnimationFrame(tick);
  }
  useEffect(()=>{drag.current=null;dragged.current=false;setHovered(null);cancelGlobeMotion();},[view,hero,motion,reducedMotion,isMobile,status]);
  useEffect(()=>{if((!pageVisible||!inView)&&spinActive.current)cancelGlobeMotion();},[pageVisible,inView]);
  function turn(target: GlobeCamera, duration=260) {
    stopRotation();cancelGlobeMotion();
    target=globeTarget(target.rotation,target.zoom);
    if(!motion||matchMedia('(prefers-reduced-motion: reduce)').matches){commitGlobe(target);return;}
    const from=globeRef.current,start=performance.now();
    const longitude=((target.rotation[0]-from.rotation[0]+540)%360)-180;
    const animate=(now:number)=>{
      const t=Math.min(1,(now-start)/duration),ease=1-(1-t)**3;
      commitGlobe(t===1?target:globeTarget([from.rotation[0]+longitude*ease,from.rotation[1]+(target.rotation[1]-from.rotation[1])*ease],from.zoom+(target.zoom-from.zoom)*ease));
      globeFrame.current=t<1?requestAnimationFrame(animate):0;
    };
    globeFrame.current=requestAnimationFrame(animate);
  }
  function rotateBy(x:number,y:number){const c=globeRef.current;turn({...c,rotation:[c.rotation[0]+x,c.rotation[1]+y]});}
  function spinGlobe(){
    if(!globe||status!=='live'||!spinCountries.length)return;
    stopRotation();cancelGlobeMotion();
    const destination=spinCountries[Math.floor(Math.random()*spinCountries.length)];
    const from=globeRef.current;
    const target=globeCameraForLocation(geoCentroid(destination),from);
    modeRef.current='country';setMode('country');setPanelSlug(null);setHovered(null);
    const land=()=>{
      spinActive.current=false;setSpinning(false);spinLandingTimer.current=undefined;
      open(destination.properties.slug,undefined,spinButton.current??undefined,destination);
    };
    if(!motion||matchMedia('(prefers-reduced-motion: reduce)').matches){commitGlobe(target);land();return;}
    spinActive.current=true;setSpinning(true);
    let previous=performance.now(),elapsed=0;
    const animate=(now:number)=>{
      if(!spinActive.current)return;
      elapsed+=Math.min(50,now-previous);previous=now;
      const progress=Math.min(1,elapsed/3200);
      commitGlobe(spinGlobeCamera(from,target,progress));
      if(progress<1)globeFrame.current=requestAnimationFrame(animate);
      else {
        globeFrame.current=0;
        // Let the destination settle visibly before the phone's chapter morph.
        if(matchMedia('(max-width:760px)').matches)spinLandingTimer.current=setTimeout(land,300);
        else land();
      }
    };
    globeFrame.current=requestAnimationFrame(animate);
  }
  function move(target: Camera) {
    cancelAnimationFrame(frame.current);
    if(target.zoom<=1.01)target=INITIAL;
    if(!motion||matchMedia('(prefers-reduced-motion: reduce)').matches){setCamera(target);return;}
    const from=cameraRef.current; const start=performance.now();
    const animate=(now:number)=>{
      const t=Math.min(1,(now-start)/260);const ease=1-(1-t)**3;
      setCamera({zoom:from.zoom+(target.zoom-from.zoom)*ease,coordinates:[from.coordinates[0]+(target.coordinates[0]-from.coordinates[0])*ease,from.coordinates[1]+(target.coordinates[1]-from.coordinates[1])*ease]});
      if(t<1)frame.current=requestAnimationFrame(animate);
    };
    frame.current=requestAnimationFrame(animate);
  }
  useEffect(()=>{
    const wasOpen=panelWasOpen.current;panelWasOpen.current=panelOpen;
    if(!panelOpen||!panelSlug)return;
    if(!motion||reducedMotion){
      setPanelContentSlug(panelSlug);setPanelPhase('ready');
      if(panelElement.current)panelElement.current.scrollTop=0;
      return;
    }
    let timer:ReturnType<typeof setTimeout>|undefined;
    const drawTitle=()=>{
      setPanelContentSlug(panelSlug);setPanelPhase('drawing');
      setPanelSequence(sequence=>sequence+1);
      if(panelElement.current)panelElement.current.scrollTop=0;
    };
    if(wasOpen&&displayedPanelSlug.current!==panelSlug){
      setPanelPhase(phase=>phase==='drawing'||phase==='leaving-drawing'?'leaving-drawing':'leaving');
      timer=setTimeout(drawTitle,80);
    }else drawTitle();
    // A new selection or close cancels the pending cuisine replacement.
    // Title and rows share one CSS timeline. The final letter unlocks the links.
    return ()=>clearTimeout(timer);
  },[panelSlug,panelOpen,motion,reducedMotion]);
  useEffect(()=>{
    if(!panelOpen)return;
    const timer=setTimeout(()=>{
      const active=document.activeElement;
      if(active===panelOpener.current||active===document.body)panelHeading.current?.focus({preventScroll:true});
    },motion&&!reducedMotion?440:0);
    return ()=>clearTimeout(timer);
  },[panelSlug,panelOpen,motion,reducedMotion]);
  function closePanel(){
    setPanelSlug(null);
    requestAnimationFrame(()=>{
      const target=panelOpener.current;
      if(target?.isConnected)target.focus({preventScroll:true});
      else section.current?.querySelector<SVGElement>('.ha-globe')?.focus({preventScroll:true});
    });
  }
  function open(slug:string,element?:SVGPathElement,trigger?:HTMLElement,feature?:any) {
    const sidePanel=globe&&!matchMedia('(max-width:760px)').matches;
    setSelected(slug);
    if(globe){stopRotation();cancelGlobeMotion();}
    try { sessionStorage.setItem(CAMERA_KEY,JSON.stringify({mode:modeRef.current,selected:slug,camera:cameraRef.current,globe:globeRef.current,interrupted:interruptedRef.current,panelSlug:sidePanel?slug:null})); } catch {}
    if(sidePanel){
      panelOpener.current=trigger??element??(document.activeElement as HTMLElement);
      // Focus the actual clicked geography, even when several countries share
      // a cuisine. Index links instead use the whole cuisine's geography.
      const geography=feature??{type:'FeatureCollection',features:(mode==='country'?countries:regions).filter(f=>f.properties.slug===slug)};
      turn(globeCameraForLocation(geoCentroid(geography),globeRef.current),480);
      setHovered(null);setPanelSlug(slug);return;
    }
    // A visible country selected from the index can share the same morph as a tap.
    element??=Array.from(section.current?.querySelectorAll<SVGPathElement>('.ha-land')??[]).find(path=>path.dataset.slug===slug&&!!path.getAttribute('d'));
    let overlay: SVGSVGElement | null=null;
    if(element && motion && !matchMedia('(prefers-reduced-motion: reduce)').matches){
      const rect=element.getBoundingClientRect(),box=element.getBBox();
      overlay=document.createElementNS('http://www.w3.org/2000/svg','svg');
      overlay.setAttribute('viewBox',`${box.x} ${box.y} ${box.width} ${box.height}`);overlay.setAttribute('aria-hidden','true');
      const path=document.createElementNS('http://www.w3.org/2000/svg','path');path.setAttribute('d',element.getAttribute('d')??'');path.setAttribute('fill','#ACAA8C');overlay.appendChild(path);
      Object.assign(overlay.style,{position:'fixed',left:`${rect.left}px`,top:`${rect.top}px`,width:`${rect.width}px`,height:`${rect.height}px`,pointerEvents:'none',zIndex:'100',viewTransitionName:'cuisine-shape'});
      document.body.appendChild(overlay);
    }
    navigate(`${basePath}/cuisines/${slug}`).catch(()=>setNotice('Could not open this cuisine. Use its link below to try again.')).finally(()=>overlay?.remove());
  }
  function changeMode(next:'country'|'region'){
    cancelGlobeMotion();
    setMode(next);setHovered(null);setPanelSlug(null);
    if(next==='region')setSelected(cuisines.find(c=>c.slug===selected)?.parent??selected);
    else setSelected(cuisines.find(c=>c.parent===selected&&counts[c.slug])?.slug??'italian');
  }
  const index = <div className="ha-index" ref={indexElement} aria-label="Cuisine index"><span className="ha-index-label">{mode==='country'?'Cuisines':'Regions'}</span>{available.map(c=><a key={c.slug} data-testid={`place-${c.slug}`} href={`${basePath}/cuisines/${c.slug}`} aria-current={selected===c.slug?'true':undefined} onMouseEnter={()=>setHovered(c.slug)} onMouseLeave={()=>setHovered(null)} onFocus={()=>setHovered(c.slug)} onBlur={()=>setHovered(null)} onClick={e=>{if(status==='live'&&!e.metaKey&&!e.ctrlKey&&!e.shiftKey&&!e.altKey){e.preventDefault();open(c.slug,undefined,e.currentTarget);}}}>{c.label}<sup>{counts[c.slug]}</sup></a>)}</div>;

  const land = shapes.map((geo:any)=>{
            const slug=geo.properties.slug;const alive=available.some(c=>c.slug===slug);const active=focusSlug===slug&&alive;
            return <path key={geo.key} data-country={geo.id} data-slug={slug} d={geo.path} className={`ha-land ${alive?'ha-live':''} ${active?'ha-active':''}`} fill={active?(globe&&shaded?'#70784c':'#868B59'):alive?(globe&&shaded?'#a0a27e':'#ACAA8C'):(globe&&shaded?'#e0dcc8':'#E5DECE')} stroke="var(--color-paper)" strokeWidth={.7} vectorEffect="non-scaling-stroke" tabIndex={alive&&geo.path&&status==='live'?0:-1} role={alive?(useSidePanel?'button':'link'):undefined} aria-controls={alive&&useSidePanel?'ha-recipe-panel':undefined} aria-expanded={alive&&useSidePanel?panelSlug===slug:undefined} aria-label={alive?`${label(slug)}, ${counts[slug]} recipes`:undefined} onMouseEnter={()=>alive&&setHovered(slug)} onMouseLeave={()=>setHovered(null)} onFocus={()=>alive&&setHovered(slug)} onBlur={()=>setHovered(null)} onClick={e=>alive&&status==='live'&&(!globe||!dragged.current)&&open(slug,e.currentTarget,undefined,geo)} onKeyDown={e=>{if(alive&&status==='live'&&(e.key==='Enter'||e.key===' ')){e.preventDefault();open(slug,e.currentTarget,undefined,geo);}}} />;
          });
  const zoom=globe?globeCamera.zoom:camera.zoom;
  const maxZoom=globe?3:6;
  return <section className={`ha ha-${placement} ${hero?'ha-hero':''} ${panelOpen?'ha-has-panel':''}`} onKeyDown={e=>{if(e.key==='Escape'&&spinning){e.preventDefault();e.stopPropagation();cancelGlobeMotion();}else if(e.key==='Escape'&&panelOpen){e.preventDefault();e.stopPropagation();closePanel();}}} onPointerDownCapture={stopRotation} onFocusCapture={stopRotation} onWheelCapture={stopRotation} id="map" ref={section} style={{'--ha-index-height':`${indexHeight}px`,'--ha-panel-width':`${panelWidth}px`,'--ha-panel-shift':`${-panelWidth/2}px`,'--ha-panel-scale':panelScale,'--ha-globe-origin':`${size.width/2}px ${globeY}px`} as CSSProperties} data-grouping={mode} data-view={view} data-finish={finish} data-auto-rotating={autoRotating} data-spinning={spinning} data-rotation={JSON.stringify(globeCamera.rotation)} data-zoom={zoom.toFixed(2)} aria-label="Kitchen atlas">
    <div className="ha-heading"><div><p className="hm-eyebrow">The food atlas</p><h2>A world of recipes</h2></div><div className="ha-heading-controls"><div className="ha-mode" role="group" aria-label="Map grouping"><button aria-pressed={mode==='country'} onClick={()=>changeMode('country')}>Countries</button><span> / </span><button aria-pressed={mode==='region'} onClick={()=>changeMode('region')}>Regions</button></div></div></div>
    <div className="ha-hints">{hero&&hint('01','The whole world on the cover')}{hint('02','A whole page for the atlas')}{hint('05',globe?'Spin the globe · tilt the view':'Equal Earth or a globe?')}{hint('06','Cuisine names, below or hidden')}{hint('04','Recipes beside the globe')}</div>
    {placement==='above'&&index}
    <div className={hero?'ha-hero-cover':'ha-map-cover'}>
      {hero&&<div className="ha-hero-title">{heroTitle}</div>}
    <div className="ha-workspace">
    <div className={`ha-surface ${status!=='live'?'ha-unavailable':''}`} ref={surface}>
      {globe?<svg className="ha-globe" data-lenis-prevent viewBox={`0 0 ${size.width} ${size.height}`} width="100%" height="100%" tabIndex={0} role="group" aria-label={`Spinning globe. Drag to rotate and tilt, or use arrow keys. ${useSidePanel?'Select a country to show its recipes beside the globe.':'Select a country to open its recipe chapter.'}`} style={{display:'block'}}
        onKeyDown={e=>{const directions:Record<string,[number,number]>={ArrowLeft:[20,0],ArrowRight:[-20,0],ArrowUp:[0,-10],ArrowDown:[0,10]};if(status==='live'&&directions[e.key]){e.preventDefault();rotateBy(...directions[e.key]);}else if(e.key==='Home'){e.preventDefault();turn(GLOBE_INITIAL);}}}
        onPointerDown={e=>{
          if(status!=='live'||!e.isPrimary||e.button!==0||!(e.target as Element).closest('.ha-land,.ha-ocean'))return;
          cancelGlobeMotion();dragged.current=false;
          drag.current={id:e.pointerId,x:e.clientX,y:e.clientY,camera:globeRef.current,moved:false};
        }}
        onPointerMove={e=>{
          const d=drag.current;if(!d||d.id!==e.pointerId)return;
          const dx=e.clientX-d.x,dy=e.clientY-d.y;
          if(!d.moved&&Math.hypot(dx,dy)<6)return;
          if(!d.moved){d.moved=true;e.currentTarget.setPointerCapture(e.pointerId);}
          dragged.current=true;setHovered(null);
          const sensitivity=90/(radius*d.camera.zoom);
          followDrag(globeTarget([d.camera.rotation[0]+dx*sensitivity,d.camera.rotation[1]-dy*sensitivity],d.camera.zoom));
        }}
        onPointerUp={e=>{if(drag.current?.id===e.pointerId)drag.current=null;}}
        onPointerCancel={()=>{drag.current=null;dragged.current=true;}}
        onLostPointerCapture={()=>{drag.current=null;}}
      >
        <g className="ha-globe-scene">
        <defs>
          <radialGradient id={`${shadeId}-sea`} cx="30%" cy="24%" r="80%"><stop offset="0" stopColor="#faf7e9"/><stop offset=".6" stopColor="#ece8d6"/><stop offset="1" stopColor="#c9cdb4"/></radialGradient>
          <radialGradient id={shadeId} cx="30%" cy="25%" r="78%"><stop offset="0" stopColor="#fffff5" stopOpacity=".28"/><stop offset=".40" stopColor="#fffff5" stopOpacity=".05"/><stop offset=".58" stopColor="#414834" stopOpacity="0"/><stop offset=".82" stopColor="#414834" stopOpacity=".13"/><stop offset="1" stopColor="#303b29" stopOpacity=".42"/></radialGradient>
          <radialGradient id={`${shadeId}-rim`}><stop offset=".80" stopColor="#454d34" stopOpacity="0"/><stop offset=".96" stopColor="#454d34" stopOpacity=".06"/><stop offset="1" stopColor="#454d34" stopOpacity=".22"/></radialGradient>
          <radialGradient id={`${shadeId}-shadow`}><stop offset="0" stopColor="#3b432d" stopOpacity=".27"/><stop offset=".35" stopColor="#3b432d" stopOpacity=".16"/><stop offset=".72" stopColor="#3b432d" stopOpacity=".045"/><stop offset="1" stopColor="#3b432d" stopOpacity="0"/></radialGradient>
        </defs>
        {shaded&&<ellipse className="ha-shadow" cx={size.width/2+sphereRadius*.06} cy={globeY+sphereRadius+14} rx={sphereRadius*.72} ry={Math.max(4,sphereRadius*.065)} fill={`url(#${shadeId}-shadow)`} pointerEvents="none"/>}
        <path className="ha-ocean" d={geoPath(projection)({type:'Sphere'})??''} fill={shaded?`url(#${shadeId}-sea)`:'#f0ecdf'} stroke={shaded?'#a9ad91':'#c8c2ad'} strokeWidth=".8"/>
        <path d={grid} fill="none" stroke={shaded?'#b5baa1':'#c8c2ad'} strokeWidth=".45" pointerEvents="none"/>
        {land}
        {shaded&&<g pointerEvents="none" aria-hidden="true">
          <path d={geoPath(projection)({type:'Sphere'})??''} fill={`url(#${shadeId})`}/>
          <path d={geoPath(projection)({type:'Sphere'})??''} fill={`url(#${shadeId}-rim)`}/>
        </g>}
        </g>
      </svg>:<ComposableMap width={size.width} height={size.height} projection={projection} style={{width:'100%',height:'100%',display:'block'}} aria-label="Select a country to open its recipes">
        <ZoomableGroup center={mapCenter} zoom={camera.zoom} minZoom={1} maxZoom={6} translateExtent={[[0,0],[size.width,size.height]]} filterZoomEvent={(e:any)=>e.type==='wheel'?(e.ctrlKey||e.metaKey):!e.type.startsWith('touch')&&e.type!=='dblclick'&&e.button!==2} onMoveStart={()=>cancelAnimationFrame(frame.current)} onMoveEnd={({coordinates,zoom})=>setCamera({coordinates:[coordinates[0]-center[0],coordinates[1]-center[1]],zoom})}>
          <path d={grid} fill="none" stroke="var(--color-hairline)" strokeWidth={.4}/>
          {land}
        </ZoomableGroup>
      </ComposableMap>}
      <div className="ha-caption" aria-live="polite" aria-hidden={panelOpen||spinning}><span>{label(focusSlug)} <small>{counts[focusSlug]??0} recipes</small></span><p>{focusRecipes.slice(0,2).map(r=>r.title).join(' · ')}</p></div>
      {status!=='live'&&<div className="ha-status" role="status"><p className="hm-eyebrow">{status==='loading'?'Loading demonstration':'Offline demonstration'}</p><h3>{status==='loading'?'Opening the atlas…':'The cookbook is still here.'}</h3><p>Use the cuisine names to open a chapter.</p><button onClick={retry}>{status==='loading'?'Finish loading':'Try the map again'} <ArrowRight className="site-arrow" size={13} aria-hidden="true"/></button></div>}
      {placement==='inside'&&index}
      <div className="ha-controls" aria-label="Map controls">{globe&&<button ref={spinButton} className="ha-spin" disabled={!ready||!spinCountries.length||status!=='live'} onClick={spinning?cancelGlobeMotion:spinGlobe}><RotateCw className="site-arrow" size={14} aria-hidden="true"/>{spinning?'Stop spinning':'Spin the globe'}</button>}{hero&&motion&&!reducedMotion&&<button className="ha-pause" aria-label={interrupted?'Automatic rotation paused':'Pause automatic rotation'} disabled={interrupted} onClick={stopRotation}>{interrupted?'Rotation paused':'Pause rotation'}</button>}<button aria-label="Zoom in" disabled={zoom>=maxZoom-.01} onClick={()=>globe?turn({...globeCamera,zoom:Math.min(maxZoom,zoom*1.5)}):move({...camera,zoom:Math.min(maxZoom,zoom*1.5)})}>+</button><button aria-label="Zoom out" disabled={zoom<=1.01} onClick={()=>globe?turn({...globeCamera,zoom:Math.max(1,zoom/1.5)}):move({...camera,zoom:Math.max(1,zoom/1.5)})}>−</button><button className="ha-reset" onClick={()=>globe?turn(GLOBE_INITIAL):move(INITIAL)}>Reset</button><button aria-label={expanded?'Exit full screen':'Expand map to full screen'} onClick={async()=>{try{if(document.fullscreenElement)await document.exitFullscreen();else await section.current?.requestFullscreen();}catch{setNotice('Full screen is unavailable in this browser.');}}}>⛶</button></div>
    </div>
    {useSidePanel&&<aside ref={panelElement} aria-hidden={!panelOpen} aria-busy={panelOpen&&panelPhase!=='ready'} inert={!panelOpen} className="ha-recipe-panel" id="ha-recipe-panel" role="region" aria-labelledby="ha-panel-title" data-lenis-prevent>
      {panelContentSlug&&<div className="ha-panel-content" data-phase={panelPhase}>
      <div className="ha-panel-header"><div><p className="hm-eyebrow">Cuisine</p><h3 id="ha-panel-title" ref={panelHeading} tabIndex={-1} aria-label={label(panelContentSlug)} onAnimationEnd={e=>{if((e.target as Element).getAttribute('data-last-letter')==='true')setPanelPhase(phase=>phase==='drawing'?'ready':phase);}}><CuisineTitle key={panelContentSlug} title={label(panelContentSlug)} /></h3></div><button type="button" aria-label="Close cuisine recipes" onClick={closePanel}>×</button></div>
      <div className="ha-panel-body" key={`${panelContentSlug}-${panelSequence}`} style={{'--ha-list-delay':`${TITLE_INK_MS+TITLE_STAGGER_MS}ms`} as CSSProperties} inert={panelPhase!=='ready'} aria-hidden={panelPhase!=='ready'}>
      <p className="ha-panel-count">{panelRecipes.length} {panelRecipes.length===1?'recipe':'recipes'}</p>
      <div className="ha-panel-recipes">{panelRecipes.map((recipe,index)=><a className={`ha-panel-recipe ${recipe.image?'has-photo':''}`} style={{'--ha-row-delay':`${Math.min(index,4)*25}ms`} as CSSProperties} href={`${basePath}/recipes/${recipe.id}`} key={recipe.id} onClick={e=>onRecipePick?.(e,recipe.id)}>
        {recipe.image&&<img src={recipeImageUrl(recipe.image,basePath)} alt="" loading="lazy"/>}<span>{mode==='region'&&<small>{label(recipe.cuisine)}</small>}<strong>{recipe.title}</strong><small>{recipe.minutes==null?'Time varies':`${recipe.minutes} min`}{recipe.marinade?` + ${recipe.marinade} min marinating`:''}{recipe.servings?` · Serves ${recipe.servings}`:''}</small></span><span className="ha-panel-arrow" aria-hidden="true"><ArrowRight className="site-arrow" size={16}/></span>
      </a>)}</div>
      {!panelRecipes.length&&<p>No recipes in this chapter yet.</p>}
      <a className="ha-chapter-link" href={`${basePath}/cuisines/${panelContentSlug}`}>Open the {label(panelContentSlug!)} chapter <ArrowRight className="site-arrow" size={13} aria-hidden="true"/></a>
      </div>
      </div>}
    </aside>}
    </div>
    </div>
    {(placement==='below'||(placement==='hidden'&&(!ready||status!=='live')))&&index}
    <div className="ha-foot"><span className="ha-help"><span className="ha-desktop">{globe?'Drag to spin & tilt · Arrow keys also work':'Drag to explore · Ctrl/⌘ + scroll to zoom'}</span><span className="ha-touch">{globe?'Drag globe to spin & tilt · Tap a country':'Tap a country · Use + and − to zoom'}</span></span><div className="ha-pan" aria-label="Move map">{([[ArrowLeft,-20,0,'west'],[ArrowUp,0,12,'north'],[ArrowDown,0,-12,'south'],[ArrowRight,20,0,'east']] as const).map(([Icon,x,y,direction])=><button key={direction} aria-label={`${globe?'Rotate':'Pan'} ${direction}`} disabled={!globe&&camera.zoom<=1.01} onClick={()=>globe?rotateBy(-x,-y):move({...camera,coordinates:[Math.max(-140,Math.min(140,camera.coordinates[0]+x/camera.zoom)),Math.max(-55,Math.min(55,camera.coordinates[1]+y/camera.zoom))]})}><Icon className="site-arrow" size={16} aria-hidden="true"/></button>)}</div><span className="ha-legend"><i />Recipes in our book</span></div>
    <div className="ha-hints ha-hints-bottom">{hint('07','Controls, without the boxes')}{hint('08','Ready before JavaScript')}</div>
    {notice&&<p className="ha-notice" role="status">{notice}</p>}
  </section>;
}
