/* MARO — the year layer.
   A year holds modules, a module holds sections, and every card belongs to a year through its section.
   Third year carries everything that exists today, unchanged. Second year has no modules yet:
   it stays empty until the material and the module names arrive. Nothing is invented here. */
window.YEARS = [
  {
    id: 'y3',
    name: 'Third year',
    ar: 'السنة التالتة',
    modules: [
      { id: 'pharma', name: 'Pharmacology', ar: 'الفارماكولوجي', sections: ['moussa', 'yasser'] },
      { id: 'patho',  name: 'Pathology',    ar: 'الباثولوجي',   sections: ['patho', 'tarek'] }
    ]
  },
  {
    id: 'y2',
    name: 'Second year',
    ar: 'السنة التانية',
    modules: []          /* waiting for the module list and the files */
  }
];
window.YEARS_BY = function(id){
  for(var i = 0; i < window.YEARS.length; i++){ if(window.YEARS[i].id === id) return window.YEARS[i]; }
  return window.YEARS[0];
};
/* which year a card belongs to, decided by its section */
window.YEAR_OF_SECTION = function(section){
  for(var i = 0; i < window.YEARS.length; i++){
    var mods = window.YEARS[i].modules || [];
    for(var j = 0; j < mods.length; j++){
      if((mods[j].sections || []).indexOf(section) > -1) return window.YEARS[i].id;
    }
  }
  return 'y3';           /* everything built so far is third year */
};
