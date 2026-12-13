import {
  validateState,
  restoreState,
  saveState,
  state,
  ui,
} from './estado.js';
import {
  displayCardNumber,
  setCardImage,
} from './catalogo.js';
import {
  renderBinder,
} from './fichario-view.js';
import {
  openCustomDialog,
  showToast,
} from './dialogos.js';

export function exportCollectionJson() {
  saveState();
  const payload = JSON.stringify(state, null, 2);
  const blob = new Blob([payload], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const safeName = (state.title || 'fichario-pokemon').toLowerCase().replace(/[^a-z0-9]+/g, '-');
  a.href = url;
  a.download = safeName + '.json';
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
  showToast('Coleção exportada em .json com sucesso!', 'success');
}
export function importCollectionJson(file) {
  if (!file) return;
  const reader = new FileReader();
  reader.onerror = () => showToast('Não foi possível abrir o arquivo.', 'error');
  reader.onload = () => {
    let backup;
    try {
      backup = validateState(JSON.parse(reader.result));
    } catch {
      showToast('Backup inválido. O fichário foi mantido.', 'error');
      return;
    }
    const count = backup.slots.filter(Boolean).length;
    openCustomDialog({
      title: 'Substituir o fichário atual?',
      message: 'O backup “' + backup.title + '” (' + count + (count === 1 ? ' carta' : ' cartas') +
        ') substituirá as cartas e configurações de “' + state.title + '”. Salve um backup antes se quiser manter os dados atuais.',
      confirmLabel: 'Substituir fichário',
      onConfirm() {
        restoreState(backup);
        ui.coverVisible = state.currentPage === 0;
        ui.selectedSlotIndex = null;
        const saved = saveState();
        renderBinder(true);
        if (saved) showToast('Fichário importado com sucesso!', 'success');
      }
    });
    document.getElementById('dialogCancelBtn').focus();
  };
  reader.readAsText(file);
}
// WebP is already compressed. Store each image directly in a ZIP32 archive.
function photoZip() {
  const files = [], directory = [];
  let offset = 0, centralSize = 0;
  const crcTable = Uint32Array.from({length:256}, (_, value) => {
    for (let bit = 0; bit < 8; bit++) value = value >>> 1 ^ (value & 1 ? 0xedb88320 : 0);
    return value;
  });
  function header(size, signature) {
    const bytes = new DataView(new ArrayBuffer(size));
    bytes.setUint32(0, signature, true);
    return bytes;
  }
  return {
    async add(name, blob) {
      const bytes = new Uint8Array(await blob.arrayBuffer());
      let crc = 0xffffffff;
      for (const byte of bytes) crc = crc >>> 8 ^ crcTable[(crc ^ byte) & 255];
      crc ^= 0xffffffff;
      const filename = new TextEncoder().encode(name);
      const local = header(30, 0x04034b50), central = header(46, 0x02014b50);
      central.setUint16(4, 20, true);
      central.setUint32(42, offset, true);
      for (const [record, shift] of [[local,0],[central,2]]) {
        record.setUint16(4 + shift, 20, true);
        record.setUint16(12 + shift, 33, true); // 1980-01-01, earliest ZIP date
        record.setUint32(14 + shift, crc, true);
        record.setUint32(18 + shift, blob.size, true);
        record.setUint32(22 + shift, blob.size, true);
        record.setUint16(26 + shift, filename.length, true);
      }
      files.push(local.buffer, filename, blob);
      directory.push(central.buffer, filename);
      offset += 30 + filename.length + blob.size;
      centralSize += 46 + filename.length;
      if (offset + centralSize > 0xffffffff) throw Error('A coleção excedeu o tamanho máximo do ZIP.');
    },
    finish() {
      const end = header(22, 0x06054b50);
      end.setUint16(8, directory.length / 2, true);
      end.setUint16(10, directory.length / 2, true);
      end.setUint32(12, centralSize, true);
      end.setUint32(16, offset, true);
      return new Blob([...files,...directory,end.buffer], {type:'application/zip'});
    }
  };
}

function exportCardImage(card, language) {
  return new Promise(resolve => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    const timer = setTimeout(() => done(null), 25000);
    function done(result) {
      clearTimeout(timer);
      img.onload = img.onerror = null;
      resolve(result);
    }
    img.onload = () => done(img);
    setCardImage(img, card, 'high', language, () => done(null));
  });
}

export async function downloadPagePhotos() {
  const button = document.getElementById('downloadHtmlBtn');
  if (button.disabled) return;
  const label = button.querySelector('span');
  const book = structuredClone(state), language = ui.lang;
  const perPage = book.rows * book.cols, pages = book.totalPages;
  const gap = book.useGap ? book.gutter : 0;
  const gridW = book.cols * book.pocketW + (book.cols-1)*gap;
  const gridH = book.rows * book.pocketH + (book.rows-1)*gap;
  const scale = Math.min(1460/gridW, 1900/gridH);
  const w = book.pocketW*scale, h = book.pocketH*scale;
  const pageW = Math.ceil(gridW*scale)+48, pageH = Math.ceil(gridH*scale)+84;
  const canvas = document.createElement('canvas');
  canvas.width = 2*pageW+36;
  canvas.height = 2*pageH+36;
  let missingImages = 0;
  button.disabled = true;
  try {
    const ctx = canvas.getContext('2d', {alpha:false});
    const archive = photoZip();
    function write(value,x,y,font,color,width) {
      ctx.fillStyle=color; ctx.font=font; ctx.textAlign='center';
      ctx.fillText(value,x,y,width);
    }
    async function drawPage(index,x,y) {
      ctx.fillStyle = book.sheetBg === 'transparent' ? '#eceaf1' : '#ffffff';
      ctx.fillRect(x,y,pageW,pageH);
      let next = 0;
      async function drawPockets() {
        while (next < perPage) {
          const i = next++, card = book.slots[index*perPage+i];
          const px = x+24+i%book.cols*(w+gap*scale);
          const py = y+24+Math.floor(i/book.cols)*(h+gap*scale);
          const img = card && await exportCardImage(card,language);
          ctx.save();
          ctx.beginPath(); ctx.roundRect(px,py,w,h,Math.min(w,h)*.05);
          ctx.fillStyle='#f9f7fa'; ctx.fill(); ctx.clip();
          if (img) {
            const size = Math.min(w/img.naturalWidth,h/img.naturalHeight);
            const iw = img.naturalWidth*size, ih = img.naturalHeight*size;
            if (book.collectionMode && card.owned === false) ctx.filter='grayscale(1)';
            ctx.drawImage(img,px+(w-iw)/2,py+(h-ih)/2,iw,ih);
            ctx.filter='none';
          } else if (card) {
            missingImages++;
            write(card.name,px+w/2,py+h/2,'bold '+Math.max(12,w*.07)+'px sans-serif','#37323d',w*.9);
          }
          if (card && book.showCardNames) {
            ctx.fillStyle='#191623df'; ctx.fillRect(px,py+h*.84,w,h*.16);
            write(card.name,px+w/2,py+h*.91,'bold '+h*.059+'px sans-serif','white',w*.95);
            write([card.setName,displayCardNumber(card.localId)].filter(Boolean).join(' · '),
              px+w/2,py+h*.975,h*.05+'px sans-serif','white',w*.95);
          }
          ctx.strokeStyle='#c8c3ce'; ctx.lineWidth=2; ctx.stroke(); ctx.restore();
        }
      }
      await Promise.all(Array.from({length:Math.min(perPage,6)},drawPockets));
      write('Página '+(index+1),x+pageW/2,y+pageH-16,'500 24px sans-serif','#655f6a',pageW*.9);
    }
    for (let first=0;first<pages;first+=4) {
      const last = Math.min(first+4,pages);
      label.textContent = 'Exportando '+(Math.floor(first/4)+1)+'/'+Math.ceil(pages/4);
      ctx.fillStyle='#e6e3ea'; ctx.fillRect(0,0,canvas.width,canvas.height);
      for (let page=first;page<last;page++) {
        const slot=page-first;
        await drawPage(page,12+(slot%2)*(pageW+12),12+Math.floor(slot/2)*(pageH+12));
      }
      const blob = await new Promise(resolve => canvas.toBlob(resolve,'image/png'));
      if (blob?.type !== 'image/png') throw Error('Este navegador não conseguiu gerar imagens PNG.');
      await archive.add('paginas-'+String(first+1).padStart(3,'0')+'-'+String(last).padStart(3,'0')+'.png',blob);
    }
    const url = URL.createObjectURL(archive.finish());
    const link = document.createElement('a');
    link.href=url; link.download=(book.title || 'fichario').replace(/[<>:"/\\|?*]/g,'-')+'.zip';
    document.body.append(link); link.click(); link.remove();
    setTimeout(()=>URL.revokeObjectURL(url),60000);
    showToast(missingImages ? 'ZIP gerado. '+missingImages+' bolso(s) com imagem indisponível exibem o nome da carta.' : 'Coleção exportada em ZIP!',missingImages ? 'info' : 'success');
  } catch (error) {
    showToast(error.message || 'Falha ao exportar as páginas.','error');
  } finally {
    canvas.width=canvas.height=1;
    button.disabled=false; label.textContent='Exportar';
  }
}
