import {useEffect,useRef,useState} from 'react';
import {Button} from '@carbon/react';
import {Image as ImageIcon,TrashCan} from '@carbon/react/icons';
import {compressVehiclePhoto,vehiclePhotoUrl} from './vehicle-photo';
import type {Vehicle} from './model';

export function VehiclePhotoField({vehicle,busy,onProcessing}:{vehicle?:Vehicle;busy:boolean;onProcessing:(loading:boolean)=>void}){
 const [draft,setDraft]=useState<string|null|undefined>(undefined),[processing,setProcessing]=useState(false),[error,setError]=useState('');
 const input=useRef<HTMLInputElement>(null),alive=useRef(true);
 useEffect(()=>{alive.current=true;return()=>{alive.current=false;onProcessing(false)}},[onProcessing]);
 const source=draft===undefined?(vehicle?vehiclePhotoUrl(vehicle):undefined):draft||undefined;
 async function choose(file?:File){
  if(!file)return;
  setError('');setProcessing(true);onProcessing(true);
  try{const photo=await compressVehiclePhoto(file);if(alive.current)setDraft(photo)}
  catch(e){if(alive.current)setError(e instanceof Error?e.message:'Não foi possível abrir a foto.')}
  finally{if(alive.current){setProcessing(false);onProcessing(false)}}
 }
 return <div className="photo-field">
  <span className="photo-label">Foto do veículo (opcional)</span>
  <div className="vehicle-photo-preview">{source?<img src={source} alt="Prévia da foto do veículo"/>:<><ImageIcon size={32}/><span>Sem foto cadastrada</span></>}</div>
  <input ref={input} type="file" accept="image/*" hidden aria-label="Selecionar foto do veículo" disabled={busy||processing} onChange={e=>{const file=e.currentTarget.files?.[0];e.currentTarget.value='';void choose(file)}}/>
  {draft!==undefined&&<input type="hidden" name="photo" value={draft??''}/>}
  <div className="photo-actions">
   <Button type="button" kind="tertiary" size="md" renderIcon={ImageIcon} disabled={busy||processing} onClick={()=>input.current?.click()}>{processing?'Preparando…':source?'Trocar foto':'Adicionar foto'}</Button>
   {source&&<Button type="button" kind="ghost" size="md" renderIcon={TrashCan} disabled={busy||processing} onClick={()=>{setDraft(null);setError('')}}>Remover foto</Button>}
  </div>
  {error&&<p className="photo-error" role="alert">{error}</p>}
 </div>;
}
