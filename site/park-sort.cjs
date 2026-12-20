(function (global, factory) {
  const sort = factory();
  if (typeof module === 'object' && module.exports) module.exports = sort;
  else global.RPParkSort = sort;
})(globalThis, function () {
  // Historical map review counts are a popularity signal, not verified visits.
  // Shared map listings cannot reliably attribute reviews to a specific park.
  function cataloguePopularity(parks) {
    const rows = parks.map(p => ({p,cid:/[?&]cid=(\d+)(?:[&#]|$)/.exec(p.mapUrl || '')?.[1]}));
    const uses = new Map();
    for (const {cid} of rows) if (cid) uses.set(cid,(uses.get(cid)||0)+1);
    return new Map(rows.filter(({p,cid})=>uses.get(cid)===1&&Number.isSafeInteger(p.reviews)&&p.reviews>0)
      .map(({p})=>[p.id,p.reviews]));
  }

  function comparePopularity(a,b,counts) {
    return (counts.get(b.id)||0)-(counts.get(a.id)||0) ||
      (b.area||0)-(a.area||0) || a.id.localeCompare(b.id,'en');
  }

  return {cataloguePopularity,comparePopularity};
});
