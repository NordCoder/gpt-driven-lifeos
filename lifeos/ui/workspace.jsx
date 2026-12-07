import React, {useEffect} from 'react';
import {flushSync} from 'react-dom';
import {createRoot} from 'react-dom/client';

function Workspace(){
  useEffect(()=>{
    import('/lifeos/assets/app.mjs').catch(()=>{
      document.getElementById('page').textContent='Не удалось загрузить LifeOS. Обновите страницу.';
    });
  },[]);
  return <>
    <a className="skip" href="#content">К содержанию</a>
    <div className="shell">
      <aside id="sidebar">
        <div className="brand"><a href="/lifeos"><strong>LifeOS</strong></a></div>
        <nav id="navigation" aria-label="Разделы"/>
        <div className="aside-foot"><a href="/">Настройки Telegram</a></div>
      </aside>
      <main id="content" tabIndex={-1}>
        <header className="top">
          <button id="menu" className="mobile icon-control" aria-label="Меню" aria-controls="sidebar" aria-expanded="false">☰</button>
          <span id="crumb">Обзор</span>
          <div className="top-actions">
            <button id="open-directory" className="directory-trigger" aria-label="Перейти к разделу" aria-haspopup="dialog" aria-keyshortcuts="Control+k Meta+k">
              <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5"/><path d="m15.4 15.4 4.7 4.7"/></svg>
              <span>Перейти</span><kbd aria-hidden="true">⌘ K</kbd>
            </button>
            <button id="reload" className="icon-control" aria-label="Обновить" title="Обновить">↻</button>
            <button id="capture" className="primary quick-add" type="button" aria-label="Добавить запись" title="Добавить запись">+</button>
          </div>
        </header>
        <div id="notice" role="status" aria-live="polite"/>
        <section id="page" aria-busy="true"><p className="muted">Загрузка LifeOS…</p></section>
      </main>
    </div>
    <nav id="mobile-navigation" aria-label="Основные разделы"/>
    <dialog id="directory" aria-labelledby="directory-title">
      <header>
        <h2 id="directory-title">Перейти к разделу</h2>
        <button id="directory-close" className="icon-control" type="button" aria-label="Закрыть поиск">×</button>
      </header>
      <div className="directory-search">
        <input id="directory-input" type="search" aria-label="Название раздела" placeholder="Например, дневник" autoComplete="off"/>
      </div>
      <div id="directory-results"/>
    </dialog>
    <dialog id="modal" aria-labelledby="modal-title">
      <form id="editor">
        <header><h2 id="modal-title">Запись</h2><button type="button" id="close" className="icon-control" aria-label="Закрыть">×</button></header>
        <div id="form-body"/>
        <p id="form-error" role="alert"/>
        <footer id="form-actions"/>
      </form>
    </dialog>
  </>;
}

function Overview({stats}){
  return <div className="react-overview">
    <nav className="overview-stats" aria-label="Сводка">
      {stats.map(({label,count,partial,route})=><a href={'#'+route} className="overview-stat" key={route}>
        <span className="overview-stat-label">{label}</span>
        <strong>{count==null?'—':count+(partial?'+':'')}</strong>
      </a>)}
    </nav>
    <div className="overview-columns">
      <div className="overview-slot" data-overview-slot="tasks"/>
      <div className="overview-slot" data-overview-slot="agenda"/>
      <div className="overview-slot" data-overview-slot="inbox"/>
      <div className="overview-slot" data-overview-slot="projects"/>
    </div>
  </div>;
}

let overviewRoot=null;
export function showOverview(host,stats){
  overviewRoot=createRoot(host);
  flushSync(()=>overviewRoot.render(<Overview stats={stats}/>));
  return Object.fromEntries([...host.querySelectorAll('[data-overview-slot]')].map(slot=>[slot.dataset.overviewSlot,slot]));
}
export function disposeOverview(){
  overviewRoot?.unmount();
  overviewRoot=null;
}

createRoot(document.getElementById('workspace-root')).render(<Workspace/>);
