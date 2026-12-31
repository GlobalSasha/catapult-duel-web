(() => {
  const base = new URL('./', document.baseURI);
  const nativeFetch = window.fetch.bind(window);
  const fail = message => {
    const box=document.querySelector('#error');
    if (box) {
      box.style.display='grid';
      box.style.zIndex=30;
      box.textContent=message;
    }
  };
  if (!window.DecompressionStream) {
    fail('Для запуска нужен современный браузер с поддержкой распаковки gzip. Обновите Chrome или Safari.');
    return;
  }
  async function load(path,signal) {
    for(let i=0;;i++) {
      try {
        const response=await nativeFetch(new URL(path,base),{signal,cache:i?'reload':'force-cache'});
        if(!response.ok) throw Error(path+' HTTP '+response.status);
        const block=new Uint8Array(await response.arrayBuffer());
        const digest=await crypto.subtle.digest('SHA-256',block);
        const hash=Array.from(new Uint8Array(digest),n=>n.toString(16).padStart(2,'0')).join('');
        if('Build/'+hash+'.bin'!==path)throw Error('Повреждён фрагмент загрузки');
        return block;
      } catch(e) {
        if(i>=2||signal?.aborted)throw e;
        await new Promise(resolve=>setTimeout(resolve,800*(i+1)));
      }
    }
  }
  window.fetch = async (input,options) => {
    const u=new URL(input instanceof Request?input.url:input,document.baseURI);
    const key=u.href.startsWith(base.href)?u.pathname.slice(base.pathname.length):'';
    const packed=Object.hasOwn(duelFiles,key)?duelFiles[key]:null;
    if(!packed)return nativeFetch(input,options);
    const [size,parts]=packed;
    const headers={'Content-Length':String(size),'Content-Type':key.endsWith('.wasm')?'application/wasm':'application/octet-stream'};
    if((options?.method||input?.method)==='HEAD')return new Response(null,{headers});
    const pending=[];
    let next=0;
    const body=new ReadableStream({
      async pull(control) {
        while(pending.length<3 && next<parts.length) {
          const path=parts[next++];
          const item=load(path,options?.signal||input?.signal);
          item.catch(()=>{});
          pending.push(item);
        }
        try {
          control.enqueue(await pending.shift());
          if(!pending.length) control.close();
        } catch(e) {
          fail('Загрузка прервалась. Проверьте соединение и обновите страницу.');
          control.error(e);
        }
      }
    });
    return new Response(body.pipeThrough(new DecompressionStream('gzip')),{headers});
  };
})();
