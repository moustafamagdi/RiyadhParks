// Display aliases only. Park IDs, coordinates and membership relationships stay intact.
const aliases={
 'Al Masif':'المصيف','Al Muhammadiyah':'المحمدية','Al Muruj':'المروج','Al Mutamarat':'المؤتمرات','Al Nadwah':'الندوة','Al Nakhil':'النخيل','Al Nazim':'النظيم','Al Nuzhah':'النزهة','Al Oud':'العود','Al Qirawan':'القيروان','Al Sharafiyah':'الشرفية','Al Sharq':'الشرق','Al Shuhada':'الشهداء','Al Sinaiyah':'الصناعية','Al Sulaymaniyah':'السليمانية','Al Wisham':'الوشام','Al Wizarat':'الوزارات','Al Wurud':'الورود','Al Zahrah':'الزهرة','Banban':'بنبان','Central Al Uraija':'العريجاء الوسطى','East Al Naseem':'النسيم الشرقي','Ghubairah':'غبيراء','Jabrah':'جبرة','King Abdulaziz':'الملك عبدالعزيز','Maghrizat':'المغرزات','Mikal':'معكال','New Manfuhah':'منفوحة الجديدة','North Al Mathar':'المعذر الشمالي','Olaishah':'عليشة','Salah Al Din':'صلاح الدين','Sayyah':'صياح','Thulaim':'ثليم','Uhud':'أحد','Ukaz':'عكاظ','Umm Sulaim':'أم سليم','Utayqah':'عتيقة','West Al Naseem':'النسيم الغربي','West Al Suwaidi':'السويدي الغربي','West Al Uraija':'العريجاء الغربي','West Umm Al Hamam':'أم الحمام الغربي'
};
export function canonicalDistrict(p){
 const original=String(p.district||''),bare=original.replace(/\s*\([^)]*\)/g,'').trim();
 const district=(aliases[bare]?'حي '+aliases[bare]:bare).replace('حي اشبيلية','حي إشبيلية');
 return {...p,district,districtKey:district,...(!p.districtEn&&aliases[bare]?{districtEn:bare}:{})};
}
