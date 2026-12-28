const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');

test('Connect redirige los botones del sistema y restaura la sesión local', () => {
  const actions = {}, sent = [];
  const session = {
    setActionHandler(action, fn) { actions[action] = fn; },
    setPositionState(state) { this.position = state; }
  };
  const ctx = { navigator: {mediaSession:session}, MediaMetadata: class { constructor(values) {Object.assign(this, values);} } };
  vm.runInNewContext(fs.readFileSync(require.resolve('../js/media-session.js'),'utf8'), ctx);
  const media = ctx.SonarisMediaSession;
  media.setHandlers({play:()=>sent.push('local')});
  media.setTrack({title:'Aquí'});
  media.setPlaying(false);
  media.setPosition(5, 120, true);
  const dest = {id:'pc', event:'a', title:'Allí', playing:true, position:30, duration:180};
  media.mirror(dest, 'PC', '', (action, value)=>sent.push(value || action));
  assert.equal(session.metadata.title,'Allí');
  assert.equal(session.position.position,30);
  assert.equal(session.playbackState,'playing');
  actions.pause(); actions.play(); actions.previoustrack(); actions.nexttrack(); actions.seekto({seekTime:42});
  assert.deepEqual(sent,['pause','play','previous','next',42]);
  media.mirror(null);
  assert.equal(session.metadata.title,'Aquí');
  assert.equal(session.position.position,5);
  assert.equal(session.playbackState,'paused');
  actions.play();
  assert.equal(sent.at(-1),'local');
});
