/* MARO — flat cartoon avatars, drawn as SVG so they stay crisp and cost nothing to load.
   Code format: f<skin 1-4>-h<hair 1-5>-c<colour 1-5>-t<0|1 headwear>  e.g. f2-h3-c1-t0 */
(function(){
'use strict';

var SKIN = { '1': '#f6d3b8', '2': '#e8b48c', '3': '#c98d5f', '4': '#8d5a3b' };
var SKIN_SHADE = { '1': '#e7bda0', '2': '#d69f76', '3': '#b47a4d', '4': '#754a30' };
var HAIR = { '1': '#2b1d16', '2': '#4a3227', '3': '#8a5a2b', '4': '#c9852f', '5': '#3a3a3f' };
var BG = { '1': '#f3e3bd', '2': '#e9dcc6', '3': '#f0d9d2', '4': '#dfe6dc', '5': '#e5dcf0' };
var BG_KEYS = ['1','2','3','4','5'];

var PRESETS = [
  'f2-h1-c1-t0', 'f3-h3-c1-t0', 'f1-h4-c4-t0', 'f4-h2-c1-t0',
  'f2-h5-c3-t0', 'f3-h1-c5-t0', 'f1-h2-c2-t0', 'f4-h4-c1-t0'
];

function norm(code){
  code = String(code || '').trim();
  var m = /^f([1-4])-h([1-5])-c([1-5])-t([01])$/.exec(code);
  if(m) return code;
  var p = /^a([1-8])$/.exec(code);
  if(p) return PRESETS[+p[1] - 1];
  return PRESETS[0];
}

function parts(code){
  var m = /^f([1-4])-h([1-5])-c([1-5])-t([01])$/.exec(norm(code));
  return { skin: m[1], hair: m[2], colour: m[3], hat: m[4] };
}

function hairShape(style, colour){
  if(style === '1'){ /* short crop */
    return '<path d="M34 100 C34 52 62 34 100 34 C138 34 166 52 166 100 C158 74 140 62 100 62 C60 62 42 74 34 100 Z" fill="' + colour + '"/>';
  }
  if(style === '2'){ /* side part */
    return '<path d="M34 102 C32 54 60 32 100 32 C142 32 168 54 166 100 C160 70 138 64 116 66 C96 68 74 78 58 96 C50 104 42 106 34 102 Z" fill="' + colour + '"/>';
  }
  if(style === '3'){ /* bun */
    return '<circle cx="100" cy="26" r="18" fill="' + colour + '"/>' +
      '<path d="M34 100 C34 52 62 34 100 34 C138 34 166 52 166 100 C158 74 140 62 100 62 C60 62 42 74 34 100 Z" fill="' + colour + '"/>';
  }
  if(style === '4'){ /* curls */
    return '<circle cx="64" cy="52" r="20" fill="' + colour + '"/><circle cx="100" cy="40" r="23" fill="' + colour + '"/>' +
      '<circle cx="136" cy="52" r="20" fill="' + colour + '"/>' +
      '<path d="M40 96 C42 62 68 48 100 48 C132 48 158 62 160 96 C150 72 128 64 100 64 C72 64 50 72 40 96 Z" fill="' + colour + '"/>';
  }
  /* long */
  return '<path d="M30 104 C28 54 60 30 100 30 C140 30 172 54 170 104 L170 148 C160 132 156 108 152 92 C146 68 128 60 100 60 C72 60 54 68 48 92 C44 108 40 132 30 148 Z" fill="' + colour + '"/>';
}

function svgFor(code){
  var p = parts(code);
  var skin = SKIN[p.skin], shade = SKIN_SHADE[p.skin], hair = HAIR[p.colour];
  var bg = BG[BG_KEYS[(parseInt(p.skin, 10) + parseInt(p.colour, 10)) % 5]];
  var hat = p.hat === '1'
    ? '<path d="M58 66 C58 38 78 24 100 24 C122 24 142 38 142 66 Z" fill="#fdfaf2" stroke="#e6dcc7" stroke-width="2"/>' +
      '<rect x="52" y="62" width="96" height="12" rx="6" fill="#f4ecdb" stroke="#e6dcc7" stroke-width="2"/>' +
      '<path d="M100 26 C112 26 122 32 128 42" stroke="#e6dcc7" stroke-width="2" fill="none"/>'
    : '';
  return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200" width="200" height="200">' +
    '<defs><clipPath id="c"><circle cx="100" cy="100" r="100"/></clipPath></defs>' +
    '<g clip-path="url(#c)">' +
    '<rect width="200" height="200" fill="' + bg + '"/>' +
    '<circle cx="100" cy="112" r="60" fill="' + shade + '"/>' +
    '<circle cx="100" cy="108" r="58" fill="' + skin + '"/>' +
    '<ellipse cx="41" cy="112" rx="9" ry="12" fill="' + skin + '"/>' +
    '<ellipse cx="159" cy="112" rx="9" ry="12" fill="' + skin + '"/>' +
    hairShape(p.hair, hair) +
    '<ellipse cx="78" cy="112" rx="6.5" ry="7.5" fill="#2a2118"/>' +
    '<ellipse cx="122" cy="112" rx="6.5" ry="7.5" fill="#2a2118"/>' +
    '<circle cx="80" cy="109.5" r="2" fill="#ffffff"/>' +
    '<circle cx="124" cy="109.5" r="2" fill="#ffffff"/>' +
    '<path d="M69 96 Q78 90 87 96" stroke="#2a2118" stroke-width="4" fill="none" stroke-linecap="round"/>' +
    '<path d="M113 96 Q122 90 131 96" stroke="#2a2118" stroke-width="4" fill="none" stroke-linecap="round"/>' +
    '<path d="M100 116 Q96 130 104 131" stroke="' + shade + '" stroke-width="3" fill="none" stroke-linecap="round"/>' +
    '<path d="M84 142 Q100 156 116 142" stroke="#7a3f33" stroke-width="4.5" fill="none" stroke-linecap="round"/>' +
    '<circle cx="66" cy="130" r="7" fill="#e79a92" opacity=".35"/>' +
    '<circle cx="134" cy="130" r="7" fill="#e79a92" opacity=".35"/>' +
    hat +
    '</g></svg>';
}

function dataUri(code){
  return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svgFor(code));
}

window.AVATAR = {
  presets: PRESETS,
  norm: norm,
  parts: parts,
  svg: svgFor,
  uri: dataUri,
  skins: ['1', '2', '3', '4'],
  styles: ['1', '2', '3', '4', '5'],
  colours: ['1', '2', '3', '4', '5'],
  swatch: function(kind, key){
    if(kind === 'skin') return SKIN[key];
    if(kind === 'hair') return HAIR[key];
    return SKIN[key];
  },
  build: function(skin, style, colour, hat){
    return 'f' + skin + '-h' + style + '-c' + colour + '-t' + (hat ? '1' : '0');
  }
};
})();
