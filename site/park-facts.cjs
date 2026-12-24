/* Shared by the public browser UI and the offline catalogue build. */
(() => {
  const shadeLabels=Object.freeze({"present": ["توجد مظلة (التغطية غير محددة)", "Canopy present (coverage unknown)"], "full": ["مظلة تغطي كل الألعاب", "Full canopy coverage"], "partial": ["مظلة تغطي بعض الألعاب", "Partial canopy coverage"], "none": ["ألعاب بلا مظلة", "No playground canopy"]});
  const labels=Object.freeze({...shadeLabels,fenced:['مسوّرة','Fenced'],unfenced:['غير مسوّرة','Not fenced'],sand:['أرضية ألعاب رملية','Sand playground'],rubber:['أرضية ألعاب ترتان','Rubber playground']});
  const isSafety=key=>Object.hasOwn(labels,key);
  function read(park){
    const tags=Array.isArray(park.features)?park.features:[];
    const amenities=[...new Set(tags)].filter(key=>!isSafety(key));
    // Explicit approved facts win over legacy tags. Unknown is never treated as No.
    const fence=park.fenced===true?'fenced':park.fenced===false?'unfenced':park.fenced==null&&tags.includes('fenced')?'fenced':null;
    const surface=park.surface==='sand'||park.surface==='rubber'?park.surface:park.surface==null&&tags.includes('rubber')?'rubber':null;
    const shade=Object.hasOwn(shadeLabels,park.shade)?park.shade:null;
    return {amenities,fence,surface,shade};
  }
  const api=Object.freeze({labels,read});
  if(typeof module==='object'&&module.exports)module.exports=api;
  else window.RPFacilityFacts=api;
})();
