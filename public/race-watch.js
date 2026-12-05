export async function watchRace({load,onTurn,wait,expired}) {
  let seen=0;
  while(true) {
    const job=await load();
    if(job.status==='error')throw new Error(job.error);
    const pending=job.beats.slice(seen);
    for(const turn of new Set(pending.map(b=>b.turn)))onTurn(pending.filter(b=>b.turn===turn));
    seen+=pending.length;
    if(job.replay)return job.replay;
    if(expired())throw new Error('比赛等待超时，请重试。');
    await wait();
  }
}
