/* MARO — Exam Crunch content.
   كل الكتب هنا بتتبني من الملفات اللي عمار بيبعتها (ميكرو د. هشام · مناعة · عملي).
   الشكل: books[].chapters[].sections[]  و  practical.cards[]
   الجزئية: { id, title, page, pageImg, blocks:[{t:'h'|'p'|'li', x, hl:[]}], points:[], mcq:{q,opts,ans,why}, written, hy }
   مفيش أي محتوى مكتوب بإيدينا — كله من المصدر بالحرف. */
window.CRUNCH = {
  built: '2026-12-22',
  books: [
    { id: 'micro',    title: 'Microbiology — د. هشام', chapters: [] },
    { id: 'immuno',   title: 'Immunology — المناعة',   chapters: [] }
  ],
  practical: {
    title: 'Practical',
    categories: ['Samples', 'Stains', 'Media', 'Tools'],
    cards: []
  }
};
