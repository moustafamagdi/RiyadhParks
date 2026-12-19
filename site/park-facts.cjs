/* Shared by the public browser UI and the offline catalogue build. */
(() => {
  const labels=Object.freeze({fenced:['مسوّرة','Fenced'],unfenced:['غير مسوّرة','Not fenced'],sand:['أرضية ألعاب رملية','Sand playground'],rubber:['أرضية ألعاب ترتان','Rubber playground']});
  const isSafety=key=>Object.hasOwn(labels,key);
  function read(park){
    const tags=Array.isArray(park.features)?park.features:[];
    const amenities=[...new Set(tags)].filter(key=>!isSafety(key));
    // Explicit approved facts win over legacy tags. Unknown is never treated as No.
    const fence=park.fenced===true?'fenced':park.fenced===false?'unfenced':park.fenced==null&&tags.includes('fenced')?'fenced':null;
    const surface=park.surface==='sand'||park.surface==='rubber'?park.surface:park.surface==null&&tags.includes('rubber')?'rubber':null;
    return {amenities,fence,surface};
  }
  const api=Object.freeze({labels,read});
  if(typeof module==='object'&&module.exports)module.exports=api;
  else window.RPFacilityFacts=api;
})();
