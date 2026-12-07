import {useEffect,useRef,useState} from 'react';
import {SoundPreviewPlayer} from '../../services/soundPreview';

export function SoundPreview({soundId}:{soundId?:string}){
 const player=useRef<SoundPreviewPlayer | null>(null);
 const [error,setError]=useState('');
 if(!player.current)player.current=new SoundPreviewPlayer();
 useEffect(()=>{setError('');return()=>player.current?.stop();},[soundId]);
 async function play(){
  setError('');
  try{await player.current!.play(soundId??'');}catch{setError('無法播放聲音，請檢查裝置音量及靜音設定。');}
 }
 return <div className="sound-preview"><button type="button" disabled={!soundId} onClick={()=>void play()}>試聽聲音</button>{error&&<p role="alert" className="warning">{error}</p>}</div>;
}
