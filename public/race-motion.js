export const finishLine=-20;
export const replayApproach=finishLine+2.8;

export function advanceFinisher(z,target,dt) {
  if(z>replayApproach)return Math.max(replayApproach,target+(z-target)*Math.exp(-4.1*dt));
  return Math.max(target,z-2.7*dt);
}

export function hasCrossed(runners,ids) {
  return ids.every(id=>runners.some(r=>r.id===id&&r.z<=finishLine-.4));
}

export function replayPosition(runner,winners) {
  return winners.includes(runner.id)
    ? {z:replayApproach,target:finishLine-.95}
    : {z:runner.z,target:runner.z};
}
