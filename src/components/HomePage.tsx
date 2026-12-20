import { useMobileLayout } from './useMobileLayout';
import { ArrowRight, ArrowDown } from 'lucide-react';
import { useEffect, useId, useRef, useState, type MouseEvent } from 'react';
import { seasonalFor } from '../data/seasonal';
import { calendarInOslo, recommendForDay, seasonalMatches, findByIngredients } from '../lib/homeRecommendations.mjs';
import { HomeAtlas } from './HomeAtlas';
import { recipeImageUrl } from '../lib/recipeImages.mjs';
import { smoothScrollTo } from '../lib/smoothScroll';

type Recipe = { id:string; title:string; cuisine:string; image:string|null; minutes:number|null; servings:number|null; date:string; intro:string; ingredients:string[]; foodType:string; tags:string[]; season:string; marinade:number };
type Cuisine = { slug:string; label:string; parent?:string|null };
type Calendar = { weekday:number; month:number; date:string };
type Props = { recipes:Recipe[]; cuisines:Cuisine[]; countries:any[]; regions:any[]; basePath:string; potSvg:string; initialCalendar:Calendar };
function OriginalPot({svg}:{svg:string}) {
  const id=useId().replace(/:/g,'');
  return <figure className="hm-original-pot" aria-hidden="true" dangerouslySetInnerHTML={{__html:svg.replaceAll('splash-',`pot-${id}-`)}} />;
}
function duration(n:number|null) {return n==null?'Time varies':n<60?`${n} min`:`${Math.floor(n/60)} hr${n%60?` ${n%60} min`:''}`;}

export function HomePage({recipes,cuisines,countries,regions,basePath,potSvg,initialCalendar}:Props) {
  const mobile = useMobileLayout();
  const [ready,setReady]=useState(false);
  const [calendar,setCalendar]=useState(initialCalendar);
  const [query,setQuery]=useState('');
  const [pantryQuery,setPantryQuery]=useState('');
  const [armedDay,setArmedDay]=useState<string|null>(null);
  const wrapper=useRef<HTMLDivElement>(null);
  const label=(slug:string)=>cuisines.find(c=>c.slug===slug)?.label??slug.replaceAll('-',' ');
  const href=(recipe:Recipe)=>`${basePath}/recipes/${recipe.id}`;

  useEffect(()=>{
    const updateCalendar=()=>setCalendar(calendarInOslo());updateCalendar();
    const timer=setInterval(updateCalendar,60000);
    const observer=new ResizeObserver(entries=>{
      for(const entry of entries)wrapper.current?.style.setProperty('--hm-header-height',`${entry.borderBoxSize?.[0]?.blockSize??entry.target.getBoundingClientRect().height}px`);
    });
    const header=document.querySelector('.site-header');
    if(header)observer.observe(header);
    const arm=(e:Event)=>setArmedDay((e as CustomEvent).detail.day);
    window.addEventListener('planner:arm',arm);setReady(true);
    return()=>{clearInterval(timer);observer.disconnect();window.removeEventListener('planner:arm',arm);};
  },[]);

  function pick(e:MouseEvent<HTMLAnchorElement>,recipe:Recipe){if(armedDay){e.preventDefault();window.dispatchEvent(new CustomEvent('planner:pick',{detail:{recipeId:recipe.id}}));}}
  const seasonal=seasonalFor(calendar.month);
  const recommendations=recommendForDay(recipes,{weekday:calendar.weekday,month:calendar.month,produce:seasonal});
  // Fixed homepage picks until recipe rankings are introduced.
  const curated=['carnitas','pasta-bolognese','tahini-chicken-with-butternut-hummus-and-bulgur-salad'];
  const featured=recipes.find(r=>r.id===curated[0]);
  const supporting=curated.map(id=>recipes.find(r=>r.id===id)).filter((r):r is Recipe=>!!r&&r.id!==featured?.id).slice(0,2);
  const searchResults=query.trim()?recipes.filter(r=>`${r.title} ${label(r.cuisine)} ${r.ingredients.join(' ')}`.toLowerCase().includes(query.trim().toLowerCase())):[];
  const pantryResults=findByIngredients(recipes,pantryQuery) as Recipe[];
  function recipeRow(r:Recipe,index?:number){return <a className="hm-recipe-row" href={href(r)} key={r.id} onClick={e=>pick(e,r)}>{index!=null&&<span className="hm-index">{String(index+1).padStart(2,'0')}</span>}<span><span className="hm-small-label">{label(r.cuisine)}</span><strong>{r.title}</strong><span className="hm-meta">{duration(r.minutes)}{r.marinade?` + ${duration(r.marinade)} marinating`:''}{r.servings?` · Serves ${r.servings}`:''}</span></span><span aria-hidden="true"><ArrowRight className="site-arrow" size={16}/></span></a>;}

  function turnPage(e:MouseEvent<HTMLAnchorElement>){
    const target=document.getElementById('recipe-search');
    if(!target)return;
    e.preventDefault();
    const headerHeight=document.querySelector('.site-header')?.getBoundingClientRect().height??0;
    smoothScrollTo(target.getBoundingClientRect().top+window.scrollY-headerHeight);
  }

  return <div ref={wrapper} className="hm hm-v2 hm-no-hints" data-home-ready={ready}>
      <section className="hm-cover-hero"><div className="hm-cover-wash" aria-hidden="true"/><div className="hm-cover-content">
        <p className="hm-eyebrow">What we make</p><h1>Magnus &amp; Tessern’s<br /><em>Recipes</em></h1><OriginalPot svg={potSvg}/>
        <p className="hm-cover-season"><span>In season</span>{seasonal.join(' · ')}</p>
        <a className="hm-turn-page" href="#recipe-search" onClick={turnPage}>Turn the page <span aria-hidden="true"><ArrowDown className="site-arrow" size={16}/></span></a>
      </div></section>
      <section className="hm-search-section hm-wrap" id="recipe-search"><div className="hm-search-line"><label htmlFor="hm-search"><span aria-hidden="true">⌕</span><input id="hm-search" type="search" value={query} onChange={e=>setQuery(e.target.value)} aria-label="Search recipes" placeholder={mobile ? 'Recipe, ingredient or cuisine…' : 'Search for a recipe, ingredient or cuisine...'} aria-controls="hm-search-results"/></label><span className="hm-book-count">{recipes.length} recipes</span></div>{query.trim()&&<div className="hm-search-results" id="hm-search-results"><p role="status">{searchResults.length} recipes for “{query}” <button className="hm-text-button" onClick={()=>setQuery('')}>Clear search</button></p>{searchResults.length?searchResults.map(r=>recipeRow(r)):<p>Nothing matches this search yet</p>}</div>}</section>
        <div className="hm-wrap hm-lower-grid" id="recent-recipes"><section className="hm-recent hm-section"><div className="hm-section-top"><div><p className="hm-eyebrow">new recipes</p><h2>Recently added</h2></div></div>{recipes.slice(0,3).map((r,i)=>recipeRow(r,i))}<a className="hm-link" href={`${basePath}/recipes`}>all recipes <ArrowRight className="site-arrow" size={13} aria-hidden="true"/></a></section>
          <section className="hm-editorial hm-section" data-testid="recommendations" data-kind={recommendations.kind}><div className="hm-section-top"><p className="hm-eyebrow">{['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'][calendar.weekday]} · {recommendations.season}</p></div><h2>{recommendations.title}</h2><p>{recommendations.description}</p><div className="hm-day-recipes">{recommendations.recipes.map((r:Recipe)=><a href={href(r)} key={r.id} onClick={e=>pick(e,r)}><span>{r.title}<small>{duration(r.minutes)}{r.marinade?` + ${duration(r.marinade)} marinating`:''}</small></span><span aria-hidden="true"><ArrowRight className="site-arrow" size={16}/></span></a>)}</div>{!recommendations.recipes.length&&<p>No recipes fit this selection yet. <a className="hm-link" href={`${basePath}/recipes`}>Browse the cookbook <ArrowRight className="site-arrow" size={13} aria-hidden="true"/></a></p>}</section></div>

      <HomeAtlas finish="shaded" view="globe" onViewChange={()=>{}} onRecipePick={(event,id)=>{const recipe=recipes.find(r=>r.id===id);if(recipe)pick(event,recipe);}} recipes={recipes} cuisines={cuisines} countries={countries} regions={regions} basePath={basePath} placement="hidden" motion={true} status="live" retry={()=>{}} hint={()=>null}/>
      <div className={`hm-wrap hm-below-atlas ${armedDay?'hm-armed':''}`}>
        {armedDay&&<p className="hm-planner-pick" role="status">Choose a recipe below to add it to {armedDay}.</p>}
        {featured&&<section className="hm-section hm-kitchen" id="favourite-recipes"><div className="hm-section-top"><div><p className="hm-eyebrow">Our favourites</p><h2>The best of the best</h2></div></div><div className="hm-feature-grid"><a className="hm-feature-recipe" data-testid="featured-recipe" href={href(featured)} onClick={e=>pick(e,featured)}><img src={recipeImageUrl(featured.image,basePath)} alt={featured.title} loading="lazy"/><div className="hm-feature-caption"><div><span className="hm-small-label">{label(featured.cuisine)}</span><h3>{featured.title}</h3><p>{duration(featured.minutes)}{featured.marinade?` + ${duration(featured.marinade)} marinating`:''} · {featured.servings?`Serves ${featured.servings}`:'For the table'}</p></div><span className="hm-photo-arrow" aria-hidden="true"><ArrowRight className="site-arrow" size={22}/></span></div></a><div className="hm-secondary-recipes">{supporting.map(r=><a href={href(r)} onClick={e=>pick(e,r)} key={r.id}><img src={recipeImageUrl(r.image,basePath)} alt={r.title} loading="lazy"/><span className="hm-small-label">{label(r.cuisine)} · {duration(r.minutes)}</span><h3>{r.title} <span aria-hidden="true"><ArrowRight className="site-arrow" size={16}/></span></h3></a>)}</div></div></section>}
        <section className="hm-pantry"><div className="hm-section-top"><div><p className="hm-eyebrow">Recipes with specific ingredients</p><h2>In season ingredients</h2></div></div><p>Some ingredients that are (probably) in season right now, and some recipes that uses them</p><div className="hm-pantry-grid">{seasonal.map(name=>{const matches=recipes.filter(r=>seasonalMatches(r,[name]).length);return <div key={name}><h3>{name}</h3>{matches.length?matches.map(r=><a href={href(r)} key={r.id} onClick={e=>pick(e,r)}>{r.title} <ArrowRight className="site-arrow" size={13} aria-hidden="true"/></a>):<span className="hm-meta">Nothing here yet</span>}</div>;})}</div><div className="hm-pantry-search"><label htmlFor="hm-pantry-search">Search for a specific ingredient</label><div><input id="hm-pantry-search" type="search" value={pantryQuery} onChange={e=>setPantryQuery(e.target.value)} placeholder="Lemon, pork, or garlic..." aria-describedby="hm-pantry-help" aria-controls="hm-pantry-results"/>{pantryQuery&&<button className="hm-text-button" data-testid="pantry-clear" onClick={()=>setPantryQuery('')}>Clear</button>}</div><p id="hm-pantry-help">Search for recipes containing ingredients. Use commas to combine ingredients</p></div>{pantryQuery.trim()?<div className="hm-pantry-results" id="hm-pantry-results"><p role="status">{pantryResults.length} {pantryResults.length===1?'recipe':'recipes'} using “{pantryQuery.trim()}”</p>{pantryResults.length?pantryResults.map(r=>recipeRow(r)):<p className="hm-pantry-empty">No recipes match yet. Try another ingredient or fewer ingredients together.</p>}</div>:null}</section>
      </div>
    </div>;
}
