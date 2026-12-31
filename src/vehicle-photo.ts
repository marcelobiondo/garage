// Keep individual photos well below the D1 value and request size limits.
export const MAX_PHOTO_BYTES=300*1024;
export const MAX_PHOTO_REQUEST=450*1024;
export const photoPrefix='data:image/jpeg;base64,';
export function vehiclePhotoUrl(v:{id:string;photo_revision?:string|null}){
 return v.photo_revision?'/api/vehicles/'+encodeURIComponent(v.id)+'/photo?v='+encodeURIComponent(v.photo_revision):undefined;
}
export async function compressVehiclePhoto(file:File):Promise<string>{
 if(!file.size||file.size>40*1024*1024)throw new Error('Escolha uma imagem de até 40 MB.');
 const url=URL.createObjectURL(file);
 try{
  const image=new Image();
  await new Promise<void>((resolve,reject)=>{image.onload=()=>resolve();image.onerror=()=>reject(new Error('Não foi possível abrir esta foto. Tente uma imagem JPG ou PNG.'));image.src=url});
  const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d');
  if(!ctx||!image.naturalWidth||!image.naturalHeight)throw new Error('Não foi possível preparar a foto.');
  // Re-encoding removes original metadata (including location).
  for(const bound of [1280,960,720,480]){
   const scale=Math.min(1,bound/Math.max(image.naturalWidth,image.naturalHeight));
   canvas.width=Math.max(1,Math.round(image.naturalWidth*scale));canvas.height=Math.max(1,Math.round(image.naturalHeight*scale));
   ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(image,0,0,canvas.width,canvas.height);
   for(const quality of [.85,.7,.55]){
    const result=canvas.toDataURL('image/jpeg',quality);
    if(result.startsWith(photoPrefix)&&Math.ceil((result.length-photoPrefix.length)*3/4)<=MAX_PHOTO_BYTES)return result;
   }
  }
  throw new Error('A foto é muito grande. Tente outra imagem.');
 }finally{URL.revokeObjectURL(url)}
}
