/* MARO — the year layer.
   A year holds modules, a module holds sections, and every card belongs to a year through its section.
   The order is the order he sees at sign-up and in Settings: first, second, third.
   Third year carries everything that exists today, unchanged. Second year has his four modules,
   each empty until its material arrives. First year is on the list with no material yet.
   Nothing is invented here. */
window.YEARS = [
  {
    id: 'y1',
    name: 'First year',
    ar: 'السنة الأولى',
    /* first year is on the list now; its material comes later, nothing is invented here */
    modules: []
  },
  {
    id: 'y2',
    name: 'Second year',
    ar: 'السنة التانية',
    /* his module names, in his order. Each module stays empty until its material arrives;
       sections are added inside the module they belong to. */
    modules: [
      { id: 'm205', name: 'Module 205', ar: 'موديول 205', sections: [] },
      { id: 'm206', name: 'Module 206', ar: 'موديول 206', sections: [] },
      { id: 'm207', name: 'Module 207', ar: 'موديول 207', sections: [] },
      { id: 'm208', name: 'Module 208', ar: 'موديول 208', sections: [] }
    ]
  },
  {
    id: 'y3',
    name: 'Third year',
    ar: 'السنة التالتة',
    modules: [
      { id: 'pharma', name: 'Pharmacology', ar: 'الفارماكولوجي', sections: ['moussa', 'yasser'] },
      { id: 'patho',  name: 'Pathology',    ar: 'الباثولوجي',   sections: ['patho', 'tarek'] }
    ]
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
