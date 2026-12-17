/* ============================================================
   Yabancı İlaç → Türkiye Muadili  (izole modül)
   - OCR cihazda (Tesseract.js), fotoğraf hiçbir yere gitmez
   - Veri: TİTCK Ruhsatlı Ürünler listesi (muadil-veri.js: ILACLAR, TITCK_TARIH)
   - Elimizde olanlar (urun_ozet) barkodla (kesin) / isimle (olabilir) işaretlenir, üste gelir
   Global: window.muadilSayfasi(q). Test kancası: window.__muTest
   ============================================================ */
(function(){
"use strict";
var HAZIR=false, STOK=null, YUKLU=false;
var esc = s => String(s).replace(/[&<>"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));

/* ---------- Harf çevirme ---------- */
const KIRIL = {а:'a',б:'b',в:'v',г:'g',д:'d',е:'e',ё:'e',ж:'j',з:'z',и:'i',й:'i',к:'k',л:'l',м:'m',н:'n',о:'o',п:'p',р:'r',с:'s',т:'t',у:'u',ф:'f',х:'kh',ц:'s',ч:'ch',ш:'sh',щ:'sh',ъ:'',ы:'i',ь:'',э:'e',ю:'iu',я:'ia',і:'i',ї:'i',є:'e',ґ:'g'};
const YUNAN = {α:'a',β:'v',γ:'g',δ:'d',ε:'e',ζ:'z',η:'i',θ:'t',ι:'i',κ:'k',λ:'l',μ:'m',ν:'n',ξ:'ks',ο:'o',π:'p',ρ:'r',σ:'s',ς:'s',τ:'t',υ:'i',φ:'f',χ:'h',ψ:'ps',ω:'o',ά:'a',έ:'e',ή:'i',ί:'i',ό:'o',ύ:'i',ώ:'o'};
const ARAP = {'ب':'b','پ':'b','ت':'t','ط':'t','ث':'s','س':'s','ص':'s','ز':'s','ذ':'s','ظ':'s','ج':'g','گ':'g','غ':'g','ژ':'g','چ':'g','ح':'h','خ':'h','ه':'h','د':'d','ض':'d','ر':'r','ش':'s','ف':'f','ڤ':'f','ق':'k','ك':'k','ک':'k','ل':'l','م':'m','ن':'n'};
const ARAP_RAKAM = {'٠':'0','١':'1','٢':'2','٣':'3','٤':'4','٥':'5','٦':'6','٧':'7','٨':'8','٩':'9','۰':'0','۱':'1','۲':'2','۳':'3','۴':'4','۵':'5','۶':'6','۷':'7','۸':'8','۹':'9','٫':'.'};

function anahtar(kelime) {
  let w = kelime.replace(/İ/g,'i').replace(/I/g,'i').toLowerCase();
  w = [...w].map(c => KIRIL[c] ?? YUNAN[c] ?? c).join('');
  w = w.normalize('NFD').replace(/[̀-ͯ]/g,'').replace(/ı/g,'i');
  w = w.replace(/[^a-z]/g,'');
  w = w.replace(/ph/g,'f').replace(/th/g,'t').replace(/kh/g,'k').replace(/ch/g,'k')
       .replace(/x/g,'ks').replace(/qu/g,'kv').replace(/q/g,'k').replace(/ck/g,'k')
       .replace(/c(?=[eiy])/g,'s').replace(/c/g,'k')
       .replace(/y/g,'i').replace(/w/g,'v').replace(/z/g,'s')
       .replace(/ae|oe/g,'e').replace(/(.)\1+/g,'$1').replace(/e$/,'');
  if (w.length > 7) w = w.replace(/(ik|at)$/,'');
  return w;
}
function iskelet(k){ return k.replace(/p/g,'b').replace(/v/g,'f').replace(/j/g,'g').replace(/[aeiou]/g,'').replace(/(.)\1+/g,'$1'); }
function arapIskelet(kelime){ return [...kelime.replace(/[ً-ْـ]/g,'')].map(c => ARAP[c] ?? '').join('').replace(/(.)\1+/g,'$1'); }
const arapMi = s => /[؀-ۿ]/.test(s);

const KANA = {'ア':'a','イ':'i','ウ':'u','エ':'e','オ':'o','カ':'ka','キ':'ki','ク':'ku','ケ':'ke','コ':'ko','ガ':'ga','ギ':'gi','グ':'gu','ゲ':'ge','ゴ':'go','サ':'sa','シ':'si','ス':'su','セ':'se','ソ':'so','ザ':'za','ジ':'ji','ズ':'zu','ゼ':'ze','ゾ':'zo','タ':'ta','チ':'ti','ツ':'tu','テ':'te','ト':'to','ダ':'da','ヂ':'ji','ヅ':'zu','デ':'de','ド':'do','ナ':'na','ニ':'ni','ヌ':'nu','ネ':'ne','ノ':'no','ハ':'ha','ヒ':'hi','フ':'fu','ヘ':'he','ホ':'ho','バ':'ba','ビ':'bi','ブ':'bu','ベ':'be','ボ':'bo','パ':'pa','ピ':'pi','プ':'pu','ペ':'pe','ポ':'po','マ':'ma','ミ':'mi','ム':'mu','メ':'me','モ':'mo','ヤ':'ya','ユ':'yu','ヨ':'yo','ラ':'ra','リ':'ri','ル':'ru','レ':'re','ロ':'ro','ワ':'wa','ヲ':'o','ン':'n','ヴ':'vu','ァ':'a','ィ':'i','ゥ':'u','ェ':'e','ォ':'o','ャ':'ya','ュ':'yu','ョ':'yo','ッ':'','ー':''};
const HANGUL_ILK = ['k','k','n','t','t','r','m','p','p','s','s','','s','s','s','k','t','p','h'];
const HANGUL_ORTA = ['a','e','a','e','o','e','o','e','o','a','e','e','o','u','o','e','i','u','u','i','i'];
const HANGUL_SON = ['','k','k','k','n','n','n','t','r','k','m','r','r','r','p','r','m','p','p','s','s','n','s','s','k','t','p','h'];
const asyaMi = s => /[゠-ヿ가-힯]/.test(s);
function asyaOkunus(kelime){
  let o='';
  for (const c of kelime){
    const k=c.charCodeAt(0);
    if (k>=0xAC00 && k<=0xD7A3){ const n=k-0xAC00; o+=HANGUL_ILK[Math.floor(n/588)]+HANGUL_ORTA[Math.floor((n%588)/28)]+HANGUL_SON[n%28]; }
    else o+=KANA[c] ?? '';
  }
  return o;
}
function asyaIskelet(latin){ return latin.replace(/[fvb]/g,'p').replace(/l/g,'r').replace(/[zj]/g,'s').replace(/d/g,'t').replace(/g/g,'k').replace(/[aeiouy]/g,'').replace(/(.)\1+/g,'$1'); }

const ES_ANLAM_LISTE = [['acetaminophen','parasetamol'],['albuterol','salbutamol'],['epinephrine','adrenalin','epinefrin'],['norepinephrine','noradrenalin','norepinefrin'],['lignocaine','lidokain'],['frusemide','furosemid'],['glyburide','glibenklamid'],['rifampin','rifampisin'],['meperidine','petidin'],['aspirin','asetilsalisilik'],['dipyrone','metamizol'],['acetylcysteine','asetilsistein'],['ciclosporin','siklosporin'],['thyroxine','levotiroksin'],['colecalciferol','kolekalsiferol'],['hyoscine','hiyosin','skopolamin'],['butylscopolamine','hiyosin','skopolamin'],['valproic','valproik','valproat']];
const ES_ANLAM = new Map();
const ASYA = new Map();
function esAnlamKur(){
  for (const [yabanci, ...turkce] of ES_ANLAM_LISTE){
    const hedef = turkce.map(anahtar).filter(k => SOZLUK.has(k));
    if (hedef.length) ES_ANLAM.set(anahtar(yabanci), hedef);
  }
  const ekle = (latinAnahtar, hedefler) => { const s=asyaIskelet(latinAnahtar); if (s.length>=4){ if(!ASYA.has(s)) ASYA.set(s,new Set()); hedefler.forEach(h=>ASYA.get(s).add(h)); } };
  SOZLUK.forEach((_,k)=>ekle(k,[k]));
  ES_ANLAM.forEach((h,k)=>ekle(k,h));
}

/* ---------- Dizin ---------- */
const BOS = new Set(['sodyum','sodium','potasyum','potassium','kalsiyum','calcium','magnezyum','magnesium','hidroklorur','hydrochloride','hidroklorid','hidrobromur','hidrat','monohidrat','dihidrat','trihidrat','hemihidrat','seskihidrat','anhidr','anhydrous','monohydrate','dihydrate','trihydrate','asit','acid','acide','maleat','maleate','besilat','besylate','tosilat','mesilat','mesylate','fumarat','fumarate','sulfat','sulfate','fosfat','phosphate','asetat','acetate','sitrat','citrate','tartarat','tartrate','suksinat','succinate','bromur','bromide','klorur','chloride','oksit','oxide','karbonat','carbonate','hidroksit','hydroxide','laktat','lactate','glukonat','gluconate','nitrat','nitrate','propionat','dipropionat','valerat','furoat','kombinasyon','kombinasyonlar','tablet','tablets','kapsul','capsule','film','oral','insan','human','ekstrakt','extract','vitamin','disodyum','disodium','arjinin','lisin','meglumin','trometamol','tuz','salt','ve','and','with',
  'solution','solutions','hypertonic','hipertonik','isotonic','suspension','süspansiyon','kapsüler','combination','combinations','kombinasyonu','other','diğer','various','preparation','preparations','product','products','agents','vitamins','electrolytes','purified','topical','topikal','emulsion','emulsions','concentrate','konsantre','dioxide','dioksit','infants','hydrochloric','hidroklorik','different','similar','indifferent','auxiliary','therapeutic','system','acids','antigen'].map(anahtar));
const ZAYIF = new Set(['sucrose','sükroz','povidone','cellulose','selüloz','sorbitol','glycerin','gliserin','glycerol','mannitol','saccharin','sakarin','aspartame','benzoate','benzoat','citric','sitrik','lactose','laktoz','gelatin','starch','nişasta','talc'].map(anahtar));
let SOZLUK = new Map();      // anahtar -> grup no listesi
let ISKELET = new Map();     // ünsüz iskeleti -> anahtar listesi
let GRUP_ANAHTAR = [];
let TUM_ANAHTAR = [];
let PREFIX = new Map();     // ilk 4 harf -> anahtar listesi (yarım/hatalı okuma için)
const GENEL_GRUP = /\b(other|others|various|miscellaneous|combination|combinations|preparation|preparations|indifferent|nutrients|agents|diğer|çeşitli|kombinasyon|kombinasyonu|kombinasyonlar|kombine)\b/i;
function indexKur(){
  SOZLUK = new Map(); ISKELET = new Map(); GRUP_ANAHTAR = []; PREFIX = new Map();
  ILACLAR.forEach((g,i)=>{
    if (GENEL_GRUP.test(g[0])){ GRUP_ANAHTAR[i]=[]; return; }   // TİTCK şemsiye kategorilerini atla (gerçek etken madde değil)
    const anah = [...new Set(g[0].split(/[^\p{L}]+/u).map(anahtar).filter(k => k.length>=4 && !BOS.has(k)))];
    GRUP_ANAHTAR[i]=anah;
    anah.forEach(k=>{
      if(!SOZLUK.has(k)) SOZLUK.set(k,[]);
      SOZLUK.get(k).push(i);
      const s=iskelet(k);
      if(s.length>=4){ if(!ISKELET.has(s)) ISKELET.set(s,new Set()); ISKELET.get(s).add(k); }
    });
  });
  TUM_ANAHTAR = [...SOZLUK.keys()];
  for (const a of TUM_ANAHTAR){ if (a.length>=4){ const p=a.slice(0,4); if(!PREFIX.has(p)) PREFIX.set(p,[]); PREFIX.get(p).push(a); } }
  esAnlamKur();
}
function mesafe1(a,b){
  if (Math.abs(a.length-b.length)>1) return false;
  let i=0,j=0,fark=0;
  while (i<a.length && j<b.length){
    if (a[i]===b[j]){ i++; j++; continue; }
    if (++fark>1) return false;
    if (a.length>b.length) i++; else if (b.length>a.length) j++; else { i++; j++; }
  }
  return fark + (a.length-i) + (b.length-j) <= 1;
}

/* ---------- Doz ---------- */
function dozlariBul(metin){
  let t = [...metin].map(c => ARAP_RAKAM[c] ?? c).join('');
  t = t.replace(/\b[\dOoIl]*\d[\dOoIl]*(?=\s*(mcg|mg|mq|rng|ml|g)\b)/gi, x => x.replace(/[Oo]/g,'0').replace(/[Il]/g,'1'));
  t = t.replace(/milli?gram(me)?s?/gi,'mg').replace(/micrograms?/gi,'mcg').replace(/\brng\b|(?<=\d\s?)rng/gi,'mg').replace(/(?<=\d\s?)mq\b/gi,'mg').replace(/(?<=\d\s?)mgs\b/gi,'mg');
  const birim = {mg:'MG','мг':'MG','ملغ':'MG','مغ':'MG','مجم':'MG','ملجم':'MG',mcg:'MCG','µg':'MCG',ug:'MCG','мкг':'MCG',ml:'ML','мл':'ML','مل':'ML',g:'G','г':'G',iu:'IU',ui:'IU','ме':'IU'};
  const re = /(\d+(?:[.,]\d+)?)\s*(mcg|µg|ug|mg|ml|iu|ui|мкг|мг|мл|ме|ملجم|مجم|ملغ|مغ|مل|g(?![a-z])|г(?![а-я]))/gi;
  const sonuc = new Set(); let m;
  while ((m=re.exec(t))) sonuc.add(m[1].replace(',','.') + ' ' + birim[m[2].toLowerCase()]);
  return [...sonuc];
}
function dozEslesir(urun, dozlar){
  return dozlar.some(d => {
    const [sayi,b] = d.split(' ');
    const s = sayi.replace('.','[.,]');
    return new RegExp('(^|[^\\d.,])' + s + '\\s*' + b + '(?![A-Z])','i').test(urun);
  });
}

/* ---------- Farmasötik form ---------- */
const FORM_KURAL = [
  ['Göz, kulak, burun ürünleri', /\b(GOZ|KULAK|BURUN|NAZAL|OFTALMIK)\b/],
  ['Enjeksiyonlar ve serumlar', /(ENJEKSIYON|ENJEKTOR|ENJEKTABL|DIALIZ|INFUZYON|AMPUL|FLAKON|SUDAKI|SETLI|SETSIZ|RINGER|DIYALIZ|IRIGASYON|ELEKTROLIT|\bI\.?V\b|\bI\.?M\b|\bS\.?C\b|KALEM|SIRINGA|TORBA|KARTUS|PARENTERAL)/],
  ['Fitil ve lavmanlar', /(SUPP?OZITUV?AR|LAVMAN|FITIL|OVUL|VAJINAL TABLET|REKTAL)/],
  ['İnhalerler', /(INHAL|DISKUS|AEROSOL|TURBUHALER|NEBUL)/],
  ['Spreyler', /SPREY/],
  ['Kremler', /KREM/],
  ['Merhemler', /(MERHEM|POMAD|POMAT)/],
  ['Jeller', /\bJEL\b|\bGEL\b/],
  ['Flasterler', /(FLASTER|TRANSDERMAL|\bBANT\b|PATCH)/],
  ['Gargaralar', /(GARGARA|AGIZ CALKALAMA)/],
  ['Losyon, şampuan, cilt solüsyonu', /(LOSYON|DERI COZELTI|TIRNAK|EMULSIYON|SAMPUAN|KUTANOZ|DERMAL|HARICEN|TOPIKAL|KOPUK)/],
  ['Efervesan tabletler', /EFERVESAN/],
  ['Tabletler', /(TABLET|KOMPRIME|\bTB\b|\bTAB\b|DRAJE|PASTIL)/],
  ['Kapsül ve kaşeler', /(KAPSUL|KASE|\bKAP\b|CAPS)/],
  ['Saşe, toz, granül', /(SASE|\bTOZ\b|GRANUL)/],
  ['Şuruplar ve ağızdan sıvılar', /(SURUP|SURUBU|SIROP|ELIKSIR|ELIXIR|SUSPANSIYON|ORAL COZELTI|ORAL SOLUSYON|AGIZDA|AGIZ YOLUYLA|ORAL DAMLA|\bORAL\b)/],
  ['Damlalar', /DAMLA/],
];
const FORM_SIRA = [...FORM_KURAL.map(k => k[0]), 'Diğer'];
const FORM_IKON = {'Tabletler':'💊','Efervesan tabletler':'🫧','Kapsül ve kaşeler':'💊','Şuruplar ve ağızdan sıvılar':'🥄','Kremler':'🧴','Merhemler':'🧴','Jeller':'🧴','Losyon, şampuan, cilt solüsyonu':'🧴','Enjeksiyonlar ve serumlar':'💉','Göz, kulak, burun ürünleri':'👁️','Spreyler':'💨','İnhalerler':'🌬️','Fitil ve lavmanlar':'🔹','Flasterler':'🩹','Saşe, toz, granül':'📦','Damlalar':'💧','Gargaralar':'🫗','Diğer':'•'};
function formBul(ad){
  const t = ad.toLocaleUpperCase('tr').replace(/İ/g,'I').replace(/Ş/g,'S').replace(/Ç/g,'C').replace(/Ğ/g,'G').replace(/Ö/g,'O').replace(/Ü/g,'U');
  for (const [ad2,re] of FORM_KURAL) if (re.test(t)) return ad2;
  return 'Diğer';
}

/* ---------- İlaç adını güzel yazma ---------- */
const KUCUK = new Set(['ve','ile','için','içinde','içeren','veya','de','da']);
const BIRIM = {MG:'mg',MCG:'mcg','µG':'mcg',G:'g',ML:'ml',L:'L',IU:'IU',IÜ:'IU',U:'U',KG:'kg','MG/ML':'mg/ml','MG/G':'mg/g','MCG/DOZ':'mcg/doz','MG/5ML':'mg/5 ml'};
const TR_KELIME = {KAPLI:'kaplı',SIVI:'sıvı',SALIMLI:'salımlı',SALINIMLI:'salınımlı',ARALIKLI:'aralıklı',KULLANIMA:'kullanıma',HAZIR:'hazır',KAPAKLI:'kapaklı',KATI:'katı',YAKI:'yakı',SPREYI:'spreyi',FLAKONU:'flakonu',AKIŞKAN:'akışkan'};
function kucukHarf(w){
  const b = w.toLocaleUpperCase('tr');
  if (TR_KELIME[b]) return TR_KELIME[b];
  if (/[ÇĞİÖŞÜçğıöşü]/.test(w)) return w.toLocaleLowerCase('tr');
  return w.toLowerCase();
}
function baslikYaz(metin){
  return metin.split(/(\s+|\/|-|\(|\))/).map(w => kucukHarf(w)).map((w,i)=>{
    if (!w.trim()) return w;
    const b = w.toLocaleUpperCase('tr');
    if (BIRIM[b]) return BIRIM[b];
    if (/^\d/.test(w)) return w.replace(/(\d)\.(\d)/g,'$1,$2').replace(/(\d)(mg|ml|mcg|g|iu)$/i,(m,d,u)=>d+' '+u.toLowerCase());
    if (i>0 && KUCUK.has(w)) return w;
    if (/^(i\.v|i\.m|s\.c|iv|im|sc)\.?$/i.test(w)) return w.toUpperCase();
    return /[çğıöşü]/.test(w) ? w.charAt(0).toLocaleUpperCase('tr')+w.slice(1) : w.charAt(0).toUpperCase()+w.slice(1);
  }).join('');
}
function ilacHtml(ad){
  const virgul = ad.lastIndexOf(',');
  let ana = virgul>0 ? ad.slice(0,virgul) : ad, kutu = virgul>0 ? ad.slice(virgul+1).trim() : '';
  const m = ana.match(/^(.*?)(?=\s%?\s*\d|\s%)/);
  let marka = m && m[1].trim() ? m[1] : ana.split(/\s+/)[0];
  if (/^[%\d]/.test(marka.trim())) marka = '';
  const detay = ana.slice(marka.length);
  return (marka ? `<span class="mu-marka">${esc(baslikYaz(marka.trim()))}</span> ` : '') + `<span class="mu-detay">${esc(baslikYaz(detay.trim()))}</span>` +
         (kutu ? `<br><span class="mu-kutu">Kutu: ${esc(baslikYaz(kutu))}</span>` : '');
}
const buyukHarf = t => t.charAt(0).toLocaleUpperCase('tr') + t.slice(1);
function okunanTemizle(t){
  return [...new Set(t.split('\n').map(x => x.replace(/[|_~=*#<>{}\[\]]+/g,' ').replace(/\s+/g,' ').trim())
    .filter(x => { const harf = (x.match(/[\p{L}\d]/gu)||[]).length; return x.length>=3 && harf/x.length>=0.6; }))].join('\n');
}

/* ---------- Stok (elimizde olanlar) ---------- */
function barNorm(b){ b = String(b||'').replace(/\D/g,''); return b.replace(/^0+/,'') || ''; }
function adKey(ad){ return String(ad||'').toLocaleUpperCase('tr').replace(/İ/g,'I').replace(/Ş/g,'S').replace(/Ç/g,'C').replace(/Ğ/g,'G').replace(/Ö/g,'O').replace(/Ü/g,'U').toLowerCase().replace(/[^a-z0-9]+/g,''); }
async function muSurum(){
  try{ const { data } = await db.from('toplama_kaydi').select('zaman').eq('durum','tamam').order('zaman',{ascending:false}).limit(1);
    return (data && data[0] && data[0].zaman) || '0'; }catch(e){ return '0'; }
}
async function stokYukle(){
  if (STOK) return STOK;
  const ck = 'mu_stok_' + location.hostname.split('.')[0];
  const ver = await muSurum();
  let rows = null;
  try{ const raw = localStorage.getItem(ck); if (raw){ const o = JSON.parse(raw); if (o.v===ver) rows = o.d; } }catch(e){}
  if (!rows){
    rows = [];
    try{
      for (let s=0;s<80000;s+=1000){
        const { data, error } = await db.from('urun_ozet').select('barkod,ad,stok').gt('stok',0).range(s,s+999);
        if (error) break; rows.push(...data); if (!data || data.length<1000) break;
      }
    }catch(e){}
    try{ localStorage.setItem(ck, JSON.stringify({v:ver, d:rows})); }catch(e){}
  }
  const bar = new Map(), ad = new Map(), pre = new Map();
  for (const r of rows){
    const st = Number(r.stok)||0; if (st<=0) continue;
    const b = barNorm(r.barkod); if (b && !bar.has(b)) bar.set(b,{ad:r.ad,stok:st});
    const k = adKey(r.ad); if (k){ if(!ad.has(k)) ad.set(k,{ad:r.ad,stok:st}); const p=k.slice(0,18); if(p.length>=12 && !pre.has(p)) pre.set(p,{ad:r.ad,stok:st}); }
  }
  STOK = {bar, ad, pre}; return STOK;
}
function stokBak(adStr, barkod){            // -> {stok, kaynak:'barkod'|'isim'} | null
  if (!STOK) return null;
  const b = barNorm(barkod);
  if (b && STOK.bar.has(b)) return { stok: STOK.bar.get(b).stok, kaynak:'barkod' };
  const k = adKey(adStr);
  if (k && STOK.ad.has(k)) return { stok: STOK.ad.get(k).stok, kaynak:'isim' };
  const p = k.slice(0,18);
  if (p.length>=12 && STOK.pre.has(p)) return { stok: STOK.pre.get(p).stok, kaynak:'isim' };
  return null;
}

/* ---------- Çekirdek eşleştirme (DOM'suz, test edilebilir) ---------- */
function bul(metin){
  const dozlar = dozlariBul(metin);
  const bulunan = new Map();   // anahtar -> 'kesin' | 'tahmin'
  const kaynak = new Map();
  const temizMetin = metin.replace(/([゠-ヿ가-힯])\s+(?=[゠-ヿ가-힯])/g,'$1');
  for (const kelime of temizMetin.split(/[^\p{L}\p{M}ー]+/u)){
    if (!kelime) continue;
    if (asyaMi(kelime)){
      const s = asyaIskelet(asyaOkunus(kelime));
      if (s.length>=4 && ASYA.has(s)) ASYA.get(s).forEach(k=>{ if(!bulunan.has(k)){ bulunan.set(k,'tahmin'); kaynak.set(k,kelime); } });
      continue;
    }
    if (arapMi(kelime)){
      const s = arapIskelet(kelime);
      if (s.length>=4 && ISKELET.has(s)) ISKELET.get(s).forEach(k=>{ if(!bulunan.has(k)){ bulunan.set(k,'tahmin'); kaynak.set(k,kelime); } });
      continue;
    }
    const k = anahtar(kelime);
    if (k.length<4 || BOS.has(k)) continue;
    if (ES_ANLAM.has(k)){ ES_ANLAM.get(k).forEach(h=>{ bulunan.set(h,'kesin'); kaynak.set(h,kelime); }); continue; }
    if (SOZLUK.has(k)){ bulunan.set(k,'kesin'); kaynak.set(k,kelime); continue; }
    // yarım okunmuş: anahtar, bir etken madde anahtarının başı mı ("paracetam" -> "parasetamol")
    // en az 7 harf + anahtarın %70'ini kapsasın (kısa/genel kelimeler yanlış ilaca kaçmasın: "extra"->"extractum" olmasın)
    if (k.length>=7){ const p=PREFIX.get(k.slice(0,4)); if (p) for (const a of p) if (a.length>k.length && a.startsWith(k) && k.length>=0.7*a.length && !bulunan.has(a)){ bulunan.set(a,'tahmin'); kaynak.set(a,kelime); } }
    // 1 harf okuma hatası — ama yalnız AYNI ilk-4-harf öbeğinde (yanlış ilaca kaçmasın)
    if (k.length>=7){ const p=PREFIX.get(k.slice(0,4)); if (p) for (const a of p) if (mesafe1(k,a) && !bulunan.has(a)){ bulunan.set(a,'tahmin'); kaynak.set(a,kelime); } }
  }
  // bölünmüş kelime: komşu latin parçalarını birleştirip dene ("para cetamol" -> "paracetamol")
  { const parca = temizMetin.split(/[^\p{L}]+/u).filter(x=>x && !arapMi(x) && !asyaMi(x));
    for (let i=0;i<parca.length-1;i++) for (let j=2;j<=3 && i+j<=parca.length;j++){
      const m = anahtar(parca.slice(i,i+j).join(''));
      if (m.length>=6 && SOZLUK.has(m) && !bulunan.has(m)){ bulunan.set(m,'tahmin'); kaynak.set(m, parca.slice(i,i+j).join(' ')); }
    } }
  if ([...bulunan.keys()].some(k=>!ZAYIF.has(k))) for (const k of [...bulunan.keys()]) if (ZAYIF.has(k)) bulunan.delete(k);
  const puan = new Map();
  bulunan.forEach((tur,k)=>SOZLUK.get(k).forEach(i=>{
    const p = puan.get(i) || { eslesen:0, tahmin:false };
    p.eslesen++; if (tur==='tahmin') p.tahmin=true;
    puan.set(i,p);
  }));
  const liste = [...puan.entries()].map(([i,p])=>({ i, ...p, oran:p.eslesen/GRUP_ANAHTAR[i].length }))
    .sort((a,b)=> b.eslesen-a.eslesen || b.oran-a.oran || (a.tahmin-b.tahmin) || ILACLAR[b.i][2].length-ILACLAR[a.i][2].length);
  const birlesik = new Map();
  for (const s of liste){
    const anah = GRUP_ANAHTAR[s.i].slice().sort().join('+');
    if (!birlesik.has(anah)) birlesik.set(anah,{ ...s, gruplar:[] });
    birlesik.get(anah).gruplar.push(s.i);
  }
  const sonListe = [...birlesik.values()].slice(0,15);
  const kutudaYazan = [...new Set([...bulunan.keys()].map(k=>kaynak.get(k)))];
  return { dozlar, sonListe, kutudaYazan };
}

/* ---------- window.__muTest (node testi için) ---------- */
window.__muTest = { indexKur, bul, get sozluk(){return SOZLUK;} };

/* ================= DOM / ARAYÜZ ================= */
function stil(){
  if (document.getElementById('muStil')) return;
  const s = document.createElement('style'); s.id='muStil';
  s.textContent = `
  .mu-kart{background:var(--kart,#fff);border:1.5px solid var(--cizgi,#e3e6ea);border-radius:14px;padding:14px;margin-bottom:14px}
  .mu-h2{font-size:15px;margin:0 0 10px;color:var(--yazi,#1d1d1d)}
  .mu-buton{display:inline-flex;align-items:center;gap:6px;background:var(--ana,#0b6e4f);color:#fff;border:0;border-radius:11px;padding:11px 16px;font-size:15px;font-weight:700;cursor:pointer}
  .mu-buton.ik{background:var(--kart,#fff);color:var(--ana,#0b6e4f);border:2px solid var(--ana,#0b6e4f)}
  .mu-satir{display:flex;gap:8px;margin-top:8px;flex-wrap:wrap}
  .mu-diller{margin-top:10px}
  .mu-diller label{display:inline-block;margin:6px 12px 0 0;font-size:13.5px;color:var(--yazi,#1d1d1d)}
  #mu-onizleme{max-width:100%;max-height:240px;display:none;margin-top:10px;border-radius:8px}
  #mu-durum{margin-top:10px;font-size:13.5px;color:var(--soluk,#666)}
  .mu-kart textarea,.mu-kart input[type=text]{width:100%;font-size:15px;padding:10px;border:1.5px solid var(--cizgi,#ccc);border-radius:10px;background:transparent;color:var(--yazi,#1d1d1d)}
  .mu-kart textarea{min-height:80px}
  .mu-not{font-size:12.5px;color:var(--soluk,#666);line-height:1.5}
  .mu-grup{border:1.5px solid var(--cizgi,#dfe5e2);border-radius:12px;padding:10px 12px;margin-bottom:10px;background:var(--kart,#fff)}
  .mu-grup .mu-bas{font-weight:800;font-size:16px;text-transform:capitalize;color:var(--yazi,#1d1d1d)}
  .mu-etiket{display:inline-block;font-size:11.5px;padding:2px 8px;border-radius:20px;background:var(--acik,#e8f5ef);color:var(--ana,#0b6e4f);margin-left:6px;font-weight:700}
  .mu-etiket.tah{background:#fff4e5;color:#b45309}
  .mu-form-bas{margin:12px 0 2px;font-weight:700;font-size:13.5px;color:var(--ana,#0b6e4f);background:var(--acik,#e8f5ef);padding:5px 10px;border-radius:7px}
  .mu-grup ul{margin:6px 0 0;padding:0;list-style:none}
  .mu-grup li{font-size:14px;margin:0;padding:8px 6px;border-top:1px solid var(--cizgi,#eef1ef)}
  .mu-grup li.doz{background:var(--acik,#e8f5ef);border-radius:7px}
  .mu-grup li.mu-elimizde{background:rgba(22,163,74,.12);border-radius:7px}
  .mu-grup li .mu-marka{font-weight:800;font-size:15px;color:var(--yazi,#1d1d1d)}
  .mu-grup li .mu-detay{color:var(--yazi,#333)}
  .mu-grup li .mu-kutu{color:var(--soluk,#666);font-size:12.5px}
  .mu-rozet{display:inline-block;font-size:12px;font-weight:800;padding:2px 8px;border-radius:20px;margin-left:6px;white-space:nowrap}
  .mu-rozet.ok{background:var(--yesil,#16a34a);color:#fff}
  .mu-rozet.belki{background:#fff4e5;color:#b45309;border:1px solid #f0c48a}
  .mu-rozet.doz{background:var(--ana,#0b6e4f);color:#fff}
  #mu-ozet .mu-bilgi{display:flex;gap:10px;align-items:baseline;padding:8px 0;border-bottom:1px solid var(--cizgi,#eef1ef);font-size:15px}
  #mu-ozet .mu-bilgi b{min-width:100px;color:var(--soluk,#666);font-weight:700;font-size:12.5px}
  #mu-ozet .mu-deger{font-weight:800;font-size:17px;color:var(--yazi,#1d1d1d)}
  #mu-ozet .mu-kaynak{color:var(--soluk,#666);font-size:12.5px}
  .mu-uyari{background:#fff4e5;border-left:4px solid #b45309;padding:10px 12px;border-radius:8px;font-size:13px;color:#7a4a08}
  .mu-grup details summary{cursor:pointer;color:var(--ana,#0b6e4f);font-size:13.5px;margin-top:6px}
  `;
  document.head.appendChild(s);
}
function scriptYukle(src){ return new Promise((ok,hata)=>{ const s=document.createElement('script'); s.src=src; s.onload=ok; s.onerror=()=>hata(new Error('yüklenemedi: '+src)); document.head.appendChild(s); }); }

async function muadilSayfasi(q){
  const btn = document.getElementById('muadilDugme'); if (btn) btn.classList.add('aktif');
  stil();
  const ic = document.getElementById('icerik');
  ic.innerHTML = `
    <button class="geri" type="button" onclick="location.hash=''">‹ Ana ekran</button>
    <div class="liste-ust"><div><h1>🌍 Yabancı İlaç → Muadil</h1><p>Yabancı kutunun fotoğrafını çek; etken maddesi aynı Türkiye ilaçları listelensin. <b>Elimizde olanlar üstte, işaretli.</b></p></div></div>
    <div id="mu-govde"><div class="yukleniyor">Veri yükleniyor…</div></div>`;
  try{
    if (!YUKLU){ if (typeof ILACLAR==='undefined') await scriptYukle('muadil-veri.js'); YUKLU=true; }
    if (!HAZIR){ indexKur(); HAZIR=true; }
  }catch(e){
    const g=document.getElementById('mu-govde'); if(g) g.innerHTML = `<div class="mu-uyari">Veri yüklenemedi: ${esc(e.message||e)}. İnternet bağlantısını kontrol edip tekrar aç.</div>`;
    return;
  }
  const g = document.getElementById('mu-govde'); if (!g) return;
  g.innerHTML = `
    <div class="mu-kart">
      <h2 class="mu-h2">1. Kutunun fotoğrafı</h2>
      <div class="mu-satir">
        <label class="mu-buton" for="mu-kamera">📷 Fotoğraf çek</label>
        <label class="mu-buton ik" for="mu-foto">🖼️ Galeriden seç</label>
      </div>
      <input type="file" id="mu-kamera" accept="image/*" capture="environment" hidden>
      <input type="file" id="mu-foto" accept="image/*" hidden>
      <div class="mu-diller">
        <span class="mu-not">Kutudaki yazı dili (ne kadar çok seçilirse okuma o kadar yavaşlar):</span><br>
        <label><input type="checkbox" checked disabled> Latin (İng/Fr/Alm…)</label>
        <label><input type="checkbox" class="mu-dil" value="ara" checked> Arapça</label>
        <label><input type="checkbox" class="mu-dil" value="fas" checked> Farsça</label>
        <label><input type="checkbox" class="mu-dil" value="rus" checked> Rusça</label>
        <label><input type="checkbox" class="mu-dil" value="ukr"> Ukraynaca</label>
        <label><input type="checkbox" class="mu-dil" value="jpn"> Japonca</label>
        <label><input type="checkbox" class="mu-dil" value="kor"> Korece</label>
        <label><input type="checkbox" class="mu-dil" value="ell"> Yunanca</label>
        <label><input type="checkbox" class="mu-dil" value="chi_sim"> Çince</label>
        <br><button type="button" class="mu-buton ik" id="mu-hepsi" style="margin-top:8px;padding:8px 14px;font-size:14px">🌍 Dili bilmiyorum, hepsini dene</button>
      </div>
      <img id="mu-onizleme" alt="">
      <div id="mu-durum"></div>
    </div>
    <div class="mu-kart">
      <h2 class="mu-h2">2. Kutuda bulunanlar</h2>
      <div id="mu-ozet" class="mu-not">Fotoğraf çekince etken madde ve doz burada görünür.</div>
      <div class="mu-satir" style="margin-top:12px"><input type="text" id="mu-elle" placeholder="Ya da etken maddeyi kendin yaz (ör. paracetamol)"></div>
      <div class="mu-satir">
        <button class="mu-buton" id="mu-ara">🔍 Ara</button>
        <button class="mu-buton ik" id="mu-temizle">Temizle</button>
      </div>
      <details style="margin-top:10px"><summary class="mu-not" style="cursor:pointer">Fotoğraftan okunan yazı (yanlışsa düzelt)</summary>
        <textarea id="mu-metin" style="margin-top:8px" placeholder="Fotoğraf okununca yazı burada görünür."></textarea></details>
    </div>
    <div class="mu-kart">
      <h2 class="mu-h2">3. Türkiye'deki muadiller</h2>
      <div id="mu-sonuc" class="mu-not">Henüz arama yapılmadı.</div>
    </div>
    <div class="mu-uyari">⚠️ Sonuçlar <b>yardımcı tahmindir</b>. Etken madde, tuz formu, doz ve farmasötik form mutlaka eczacı tarafından kutu/prospektüs ile doğrulanmalıdır. Arapça/Farsça sesli harfsiz okunduğu için o eşleşmeler "tahmin" işaretlenir.</div>
    <p class="mu-not">Veri: TİTCK Ruhsatlı Beşeri Tıbbi Ürünler Listesi (${esc(typeof TITCK_TARIH!=='undefined'?TITCK_TARIH:'')}), ruhsatı askıda olanlar hariç. OCR tarayıcıda yapılır, fotoğraf hiçbir yere gönderilmez.</p>`;

  document.getElementById('mu-foto').addEventListener('change', fotoOku);
  document.getElementById('mu-kamera').addEventListener('change', fotoOku);
  document.getElementById('mu-ara').onclick = araCiz;
  document.getElementById('mu-temizle').onclick = () => { ['mu-metin','mu-elle'].forEach(i=>document.getElementById(i).value=''); document.getElementById('mu-foto').value=''; document.getElementById('mu-kamera').value=''; document.getElementById('mu-onizleme').style.display='none'; araCiz(); };
  document.getElementById('mu-hepsi').onclick = () => {
    const k=[...document.querySelectorAll('.mu-dil')]; const hep=k.every(x=>x.checked); k.forEach(x=>x.checked=!hep);
    document.getElementById('mu-hepsi').textContent = hep ? '🌍 Dili bilmiyorum, hepsini dene' : '↩️ Seçimi kaldır';
  };
  document.getElementById('mu-elle').addEventListener('keydown', e=>{ if(e.key==='Enter') araCiz(); });
  stokYukle();  // arka planda stok
  const el = document.getElementById('mu-elle'); if (q){ el.value=q; araCiz(); } else el.focus();
}

async function kucult(dosya){
  const img = await createImageBitmap(dosya);
  const uzun = Math.max(img.width, img.height);
  const hedef = uzun < 1600 ? 1600 : Math.min(uzun, 2800);   // küçük fotoğrafı büyüt, büyüğü makul tut
  const olcek = hedef / uzun;
  const c = document.createElement('canvas'); c.width=Math.round(img.width*olcek); c.height=Math.round(img.height*olcek);
  const x = c.getContext('2d'); x.imageSmoothingEnabled=true; x.imageSmoothingQuality='high';
  x.filter='grayscale(1) contrast(1.6) brightness(1.06)'; x.drawImage(img,0,0,c.width,c.height);
  return c;
}
async function fotoOku(e){
  const dosya = e.target.files[0]; if (!dosya) return;
  const durum = document.getElementById('mu-durum');
  const on = document.getElementById('mu-onizleme'); on.src = URL.createObjectURL(dosya); on.style.display='block';
  const diller = ['eng', ...[...document.querySelectorAll('.mu-dil:checked')].map(x=>x.value)];
  try{
    durum.textContent = 'OCR hazırlanıyor…';
    if (typeof Tesseract==='undefined') await scriptYukle('https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js');
    durum.textContent = 'Yazı okunuyor… (ilk seferde dil dosyaları indiği için 1-2 dk sürebilir)';
    const tuval = await kucult(dosya);
    const worker = await Tesseract.createWorker(diller, 1, { logger: m => { if (m.status==='recognizing text') durum.textContent = 'Yazı okunuyor… %'+Math.round(m.progress*100); } });
    let txt = '';
    for (const psm of ['3','11','6']){   // otomatik + dağınık + blok: üçünü birleştir, kutu yazısını daha iyi yakala
      try{ await worker.setParameters({ tessedit_pageseg_mode: psm, preserve_interword_spaces:'1', user_defined_dpi:'300' }); const { data } = await worker.recognize(tuval); txt += '\n' + (data.text||''); }catch(_){}
    }
    await worker.terminate();
    document.getElementById('mu-metin').value = okunanTemizle(txt);
    durum.textContent = 'Okuma bitti. Sonuçlar aşağıda.';
    araCiz();
  }catch(hata){ durum.textContent = 'Okuma yapılamadı: ' + (hata.message||hata) + ' — İnterneti kontrol et ya da etken maddeyi elle yaz.'; }
}

function satirHtml(baslik,deger,alt){
  return `<div class="mu-bilgi"><b>${esc(baslik)}</b><div><div class="mu-deger">${esc(deger)}</div>${alt?`<div class="mu-kaynak">${esc(alt)}</div>`:''}</div></div>`;
}
function araCiz(){
  const metin = ((document.getElementById('mu-elle').value||'') + '\n' + (document.getElementById('mu-metin').value||'')).trim();
  const kutu = document.getElementById('mu-sonuc'); const ozet = document.getElementById('mu-ozet');
  if (!metin){ kutu.textContent='Henüz arama yapılmadı.'; ozet.textContent='Fotoğraf çekince etken madde ve doz burada görünür.'; return; }
  const { dozlar, sonListe, kutudaYazan } = bul(metin);
  const ilk = sonListe.filter(x=>x.oran>=1).slice(0,3);
  ozet.innerHTML =
    satirHtml('Etken madde', ilk.length ? ilk.map(x=>buyukHarf(ILACLAR[x.i][0])).join(' · ') : 'Bulunamadı', kutudaYazan.length ? 'Kutuda yazan: '+kutudaYazan.join(', ') : '') +
    satirHtml('Doz', dozlar.length ? dozlar.map(d=>d.replace('.',',').replace(/ (MG|MCG|ML|G)$/,(m,b)=>' '+b.toLowerCase())).join(' · ') : 'Okunamadı', dozlar.length ? '' : 'Dozu aşağıya yazıp (ör. 500 mg) Ara\'ya basabilirsin.') +
    (sonListe.some(x=>x.tahmin) ? '<p class="mu-not" style="color:#b45309">⚠️ Farklı alfabeden/bulanık yazıdan bulundu, tahmindir. Kutuyla karşılaştır.</p>' : '');
  const goster = sonListe.filter(x => x.oran>=1 || x.eslesen>=2);   // zayıf/tek-kelime eşleşmeleri gösterme (çöp liste olmasın)
  if (!goster.length){ kutu.innerHTML='Net bir eşleşme çıkmadı. Kutudaki İngilizce etken maddeyi (ilaç adının altında küçük yazar) "elle" kutusuna yazıp tekrar dene.'; return; }
  kutu.innerHTML = '';
  let elimizdeToplam = 0;
  for (const s of goster){
    const em = ILACLAR[s.i][0];
    const atc = [...new Set(s.gruplar.map(i=>ILACLAR[i][1]))].filter(Boolean).join(', ');
    // ürünleri topla (ad+barkod), ada göre tekille
    const gorulen = new Set(); const urunler = [];
    for (const i of s.gruplar) for (const u of ILACLAR[i][2]){ const ad=u[0]; if(gorulen.has(ad)) continue; gorulen.add(ad); urunler.push(u); }
    const d = document.createElement('div'); d.className='mu-grup';
    const tam = s.oran>=1;
    d.innerHTML = `<div class="mu-bas">${esc(em)}${atc?`<span class="mu-etiket">ATC ${esc(atc)}</span>`:''}` +
      (s.tahmin ? '<span class="mu-etiket tah">tahmin – kontrol et</span>' : '') +
      (!tam ? '<span class="mu-etiket tah">farklı tuz / kombinasyon</span>' : '') + '</div>';
    // forma göre ayır
    const formlar = new Map();
    for (const u of urunler){ const f=formBul(u[0]); if(!formlar.has(f)) formlar.set(f,[]); formlar.get(f).push(u); }
    const stokVar = u => !!stokBak(u[0], u[1]);
    const sirala = arr => arr.sort((a,b)=> (stokVar(b)-stokVar(a)) || (dozEslesir(b[0],dozlar)-dozEslesir(a[0],dozlar)));
    const formSirasi = [...formlar.keys()].sort((a,b)=>
      (formlar.get(b).some(stokVar)-formlar.get(a).some(stokVar)) ||
      (formlar.get(b).some(u=>dozEslesir(u[0],dozlar))-formlar.get(a).some(u=>dozEslesir(u[0],dozlar))) ||
      FORM_SIRA.indexOf(a)-FORM_SIRA.indexOf(b));
    const liYap = u => {
      const li=document.createElement('li'); const st=stokBak(u[0],u[1]);
      let rozet='';
      if (st){ elimizdeToplam++; rozet = st.kaynak==='barkod'
        ? `<span class="mu-rozet ok">✓ elimizde var · ${st.stok} adet</span>`
        : `<span class="mu-rozet belki">≈ elimizde olabilir · ${st.stok} adet</span>`; }
      else if (dozlar.length && dozEslesir(u[0],dozlar)) rozet = `<span class="mu-rozet doz">aynı doz</span>`;
      li.innerHTML = ilacHtml(u[0]) + rozet;
      if (st) li.className='mu-elimizde'; else if (dozlar.length && dozEslesir(u[0],dozlar)) li.className='doz';
      return li;
    };
    for (const f of formSirasi){
      const liste = sirala(formlar.get(f));
      const h = document.createElement('div'); h.className='mu-form-bas'; h.textContent = `${FORM_IKON[f]||'•'} ${f} (${liste.length})`;
      d.appendChild(h);
      const ul = document.createElement('ul'); liste.slice(0,4).forEach(u=>ul.appendChild(liYap(u))); d.appendChild(ul);
      if (liste.length>4){
        const det=document.createElement('details'); det.innerHTML=`<summary>${liste.length-4} ürün daha</summary>`;
        const ul2=document.createElement('ul'); liste.slice(4).forEach(u=>ul2.appendChild(liYap(u))); det.appendChild(ul2); d.appendChild(det);
      }
    }
    kutu.appendChild(d);
  }
  let bas = '';
  if (elimizdeToplam) bas += `<p class="mu-not" style="color:var(--yesil,#16a34a);font-weight:700">✓ Yeşil işaretli ${elimizdeToplam} ürün elinizde var — üstte.</p>`;
  if (dozlar.length) bas += '<p class="mu-not">Yeşil zeminli satırlar kutudaki dozla aynı.</p>';
  if (bas) kutu.insertAdjacentHTML('afterbegin', bas);
}

window.muadilSayfasi = muadilSayfasi;
})();
