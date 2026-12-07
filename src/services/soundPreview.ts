import {builtinSounds} from '../domain/alarms';

export class SoundPreviewPlayer {
 private audio?:HTMLAudioElement;
 constructor(private createAudio:(url:string)=>HTMLAudioElement=url=>new Audio(url)){}
 async play(id:string){
  this.stop();
  const sound=builtinSounds.find(item=>item.id===id);
  if(!sound)throw new Error('所選聲音無法試聽');
  const audio=this.createAudio(sound.file);
  this.audio=audio;
  audio.onended=()=>{if(this.audio===audio)this.audio=undefined;};
  try{await audio.play();}catch(error){if(this.audio===audio)this.audio=undefined;throw error;}
 }
 stop(){if(this.audio){this.audio.pause();this.audio.currentTime=0;this.audio=undefined;}}
}
