/**
 * 访问数统计JS
*/
(function () {
  const ApiUrl = '/api/visitor-count';
  const SiteKey = 'SiteUV';
  const Target = window.location.hostname + window.location.pathname;
  const PageKey = window.location.pathname;

  function getPageFields() {
    const Value = localStorage.getItem(PageKey);
    return Value ? Value.split('|').map(Field => Field.trim()).filter(Boolean) : [];
  }
  function hasPageUV() {
    return getPageFields().includes('UV');
  }
  function setPageUV() {
    const Fields = getPageFields();
    if (!Fields.includes('UV')) {
      Fields.unshift('UV');
      localStorage.setItem(PageKey, Fields.join(' | '));
    }
  }

  async function visitStat() {
    const isPageNew = !hasPageUV();
    const isSiteNew = localStorage.getItem(SiteKey) !== 'UV';

    const Res = await fetch(ApiUrl, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        Target,
        NewVisitor: isPageNew,
        NewSiteVisitor: isSiteNew
      })
    });
    if (!Res.ok) return;
    const Data = await Res.json();
    if (isPageNew) setPageUV();
    if (isSiteNew) localStorage.setItem(SiteKey, 'UV');
    updateStatistics(Data);
  }

  function updateStatistics(Data) {
    setTxt('PageMeter_site_uv', Data.Site?.VisitorCount);
    setTxt('PageMeter_site_pv', Data.Site?.VisitCount);
    setTxt('PageMeter_page_uv', Data.Page?.VisitorCount);
    setTxt('PageMeter_page_pv', Data.Page?.VisitCount);
  }
  function setTxt(Id, Val) {
    const Ele = document.getElementById(Id);
    if (Ele) Ele.textContent = Val || 0;
  }

  if (document.readyState === 'loading')
    document.addEventListener('DOMContentLoaded', visitStat);
  else visitStat();
})();