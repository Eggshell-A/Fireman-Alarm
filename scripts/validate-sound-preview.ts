import assert from 'node:assert/strict';
import {SoundPreviewPlayer} from '../src/services/soundPreview';
const instances:FakeAudio[]=[];
class FakeAudio {
 currentTime=0; paused=false; onended:(()=>void)|null=null;
 constructor(public src:string){instances.push(this);}
 async play(){}
 pause(){this.paused=true;}
}
const player=new SoundPreviewPlayer((url)=>new FakeAudio(url) as unknown as HTMLAudioElement);
await player.play('chime');assert(instances[0].src.endsWith('/chime.wav'));
await player.play('pulse');assert.equal(instances[0].paused,true);assert(instances[1].src.endsWith('/pulse.wav'));
player.stop();assert.equal(instances[1].paused,true);
await assert.rejects(()=>player.play('unknown'));
console.log('sound preview checks passed');
