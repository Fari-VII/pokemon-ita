'use strict';
importScripts('delta.js');

const steps = {
  original: {
    url:'https://magickappy.github.io/boundless-black-2/download/boundless-black-2-v1.1.0.xdelta',
    title:'Boundless Black 2 v1.1.0', bytes:76218083, from:'D4427FD1', to:'EDD59D15',
    sha:'f5114662588c1c8862e413168b35009b1ee5835ee36e0a6254e30b060523d516'
  },
  standard: {
    url:'patch/01-BB2-1.1.0-ENG-a-Standard-ITA.xdelta',
    title:'Standard ITA', bytes:8031128, from:'EDD59D15', to:'4457580C',
    sha:'32e186b13132e38440107c8b612e6a4f3773aa25e151a3b560dea1a91e550ebf'
  },
  definitive: {
    url:'patch/02-BB2-1.1.0-Standard-ITA-a-Definitive-ITA.xdelta',
    title:'Definitive ITA', bytes:25778729, from:'4457580C', to:'E6C0A969',
    sha:'3bc6be3fd9ef4c7f7e545ae58d9149a8cd20190d4a05a2489fcf33d0176abc81'
  },
  quetzal: {
    url:'patch/Quetzal-ITA-7B20-da-Emerald-USA.bps',
    title:'Quetzal ITA 7B20', bytes:15331477, from:'1F1C08FB', to:'05112FD8',
    sha:'c308820b84f41c0fe5c397df7067572809366a27116c963d5f27d42962cee653'
  }
};
let sent='';
function report(message, progress) {
  const percent=Math.max(0,Math.min(99,Math.floor(progress*100)));
  if (sent===message+percent) return;
  sent=message+percent;
  postMessage({type:'progress',message,percent});
}
async function download(step, progress) {
  let bytes;
  const timer = new AbortController();
  const id = setTimeout(()=>timer.abort(), 240000);
  try {
    const result = await fetch(step.url, {credentials:'omit',referrerPolicy:'no-referrer',signal:timer.signal});
    if (!result.ok) throw Error();
    const reader=result.body.getReader();
    bytes=new Uint8Array(step.bytes);
    let at=0;
    while (true) {
      const {done,value}=await reader.read();
      if (done) break;
      bytes.set(value,at);
      at+=value.length;
      progress(at/step.bytes);
    }
    check(at===step.bytes);
  } catch {
    throw Error(step===steps.original ?
      'La patch inglese non è raggiungibile. Crea Boundless v1.1.0 dal sito di magickappy indicato nella guida e scegli qui il file .nds ottenuto.' :
      'Download della patch interrotto. Verifica la connessione e scegli di nuovo il file.');
  } finally { clearTimeout(id); }
  const digest=new Uint8Array(await crypto.subtle.digest('SHA-256',bytes));
  const hash=Array.from(digest,b=>b.toString(16).padStart(2,'0')).join('');
  if (hash!==step.sha) throw Error('La patch scaricata non corrisponde alla versione prevista. Aggiorna la pagina e riprova.');
  return bytes;
}

// BPS1 per la patch Quetzal. Controlla tutti e tre i CRC.
function bps(source,patch,progress) {
  const input=readLocal(source,0,source.size);
  const end=patch.length-12, view=new DataView(patch.buffer,patch.byteOffset);
  check(view.getUint32(0)===0x42505331);
  check(crc32(input)===view.getUint32(end,true));
  check(crc32(patch.subarray(0,end+8))===view.getUint32(end+8,true));
  let p=4;
  function num() {
    let v=0, factor=1;
    while (p<end && factor<=0x100000000) {
      const b=patch[p++];
      v+=(b&127)*factor;
      if (b&128) return v;
      factor*=128; v+=factor;
    }
    throw Error('Patch BPS incompleta.');
  }
  function offset() { const n=num(); return (n%2 ? -1 : 1)*Math.floor(n/2); }
  check(num()===source.size && num()===32*MB);
  const skip=num(); p+=skip;
  const out=new Uint8Array(32*MB);
  let t=0,s=0,d=0,marker=0;
  while (t<out.length) {
    const cmd=num(), op=cmd%4, n=Math.floor(cmd/4)+1;
    check(t+n<=out.length);
    if (op===0) {
      check(t+n<=input.length);
      out.set(input.subarray(t,t+n),t);
    } else if (op===1) {
      check(p+n<=end);
      out.set(patch.subarray(p,p+n),t); p+=n;
    } else if (op===2) {
      s+=offset(); check(s>=0 && s+n<=input.length);
      out.set(input.subarray(s,s+n),t); s+=n;
    } else {
      d+=offset(); check(d>=0 && d<t);
      for (let k=0;k<n;k++) out[t+k]=out[d++];
    }
    t+=n;
    if (t>=marker) { progress(t/out.length); marker=t+256*1024; }
  }
  const crc=crc32(out);
  check(p===end && crc===view.getUint32(end+4,true));
  return {blob:new Blob([out],{type:'application/octet-stream'}),code:hex(crc)};
}

function route(code,edition) {
  if (edition==='quetzal') {
    if (code==='1F1C08FB') return [steps.quetzal];
    throw Error('File incompatibile (CRC32 '+code+'). Serve Emerald in inglese USA/Europe, senza modifiche. Smeraldo italiano e Quetzal già installato non vanno bene.');
  }
  if (code==='E6C0A969') throw Error('Hai già la Definitive ITA aggiornata. Per creare la Standard riparti da Nero 2 o da Boundless v1.1.0 in inglese.');
  if (code==='4457580C' && edition==='standard') throw Error('Hai già la Standard ITA aggiornata. Puoi aprirla in melonDS o scegliere Definitive ITA.');
  if (code==='EE48259D') throw Error('Questa è la Standard 15 precedente alla correzione Box. Riparti dal file inglese di Nero 2 o di Boundless v1.1.0.');
  if (['362B6CC1','4CF04346','90013F3D','4AD7AB6F'].includes(code))
    throw Error('Questa versione è precedente alla 1.1.0. Riparti da Nero 2 o da Boundless v1.1.0 in inglese e conserva il salvataggio.');
  const order=[steps.original,steps.standard,steps.definitive];
  const start=order.findIndex(s=>s.from===code);
  if (start<0) throw Error('File incompatibile (CRC32 '+code+'). Controlla le versioni accettate nella guida e usa una copia senza altre modifiche.');
  return order.slice(start,edition==='standard'?2:3);
}
async function run({file,edition}) {
  const gba=edition==='quetzal';
  if (/\.(zip|rar|7z)$/i.test(file.name)) throw Error('Estrai prima l’archivio. Poi scegli il file '+(gba?'.gba':'.nds')+' che trovi al suo interno.');
  if (!file.name.toLowerCase().endsWith(gba?'.gba':'.nds')) throw Error('Seleziona un file '+(gba?'.gba per Quetzal.':'.nds per Boundless Black 2.'));
  if (gba && file.size===32*MB) {
    const code=hex(crc32(readLocal(file,0,file.size)));
    if (code==='05112FD8') throw Error('Hai già Quetzal ITA 7B20. Apri direttamente questo file nel tuo emulatore GBA.');
  }
  if (file.size!==(gba?16:512)*MB) throw Error(gba?'Serve Emerald in inglese da 16 MiB. Se hai già Quetzal, riparti da Emerald senza modifiche.':'Serve un file .nds da 512 MiB. Usa la copia completa, senza riduzione delle dimensioni (trim).');
  let crc=0;
  for (let at=0; at<file.size; at+=8*MB) {
    crc=crc32(readLocal(file,at,at+8*MB),crc);
    report('Controllo del file',0.15*(at+8*MB)/file.size);
  }
  let code=hex(crc), blob=file;
  const path=route(code,edition);
  for (const [i,step] of path.entries()) {
    check(code===step.from);
    const stepNo=path.length>1 ? (i+1)+'/'+path.length+' · ' : '';
    const status=(mode,f)=>report(stepNo+mode+' '+step.title,0.15+0.85*(i+f)/path.length);
    status('Scarico',0);
    const patch=await download(step,f=>status('Scarico',0.45*f));
    const result=(gba?bps:xdelta)(blob,patch,f=>status('Applico',0.45+0.55*f));
    if (result.code!==step.to) throw Error('Il controllo finale non è riuscito. Riprova con una copia integra.');
    blob=result.blob; code=result.code;
  }
  const name=gba?'Pokemon-Quetzal-ITA-7B20.gba':'Boundless-Black-2-v1.1.0-'+(edition==='standard'?'Standard':'Definitive')+'-ITA.nds';
  postMessage({ type:'done', blob, code, name });
}
self.onmessage=({data})=>run(data).catch(e=>postMessage({type:'error',message:e.name==='Error'?e.message:'Impossibile leggere il file. Riprova in un browser aggiornato, preferibilmente su PC.'}));
