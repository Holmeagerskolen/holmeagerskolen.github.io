const progressKey = 'faellesrummet-expedition-progress';
export const expeditionGoal = 49;

export function readExpeditionProgress(playerId) {
  const key = progressKey + ':' + playerId;
  try {
    const current = localStorage.getItem(key);
    const legacy = current === null ? localStorage.getItem(progressKey) : null;
    const value = Number(current ?? legacy);
    const progress = Number.isInteger(value) && value >= 0 && value <= expeditionGoal ? value : 0;
    if (legacy !== null) {
      localStorage.setItem(key, String(progress));
      localStorage.removeItem(progressKey);
    }
    return progress;
  } catch {
    return 0;
  }
}

export function saveExpeditionProgress(playerId, progress) {
  try {
    const best = Math.max(readExpeditionProgress(playerId), progress);
    localStorage.setItem(progressKey + ':' + playerId, String(best));
  } catch {
    // The current game can continue even if the browser blocks storage.
  }
}

export async function fetchExpeditionTrophy(client, playerId) {
  const result = await client.rpc('my_expedition_trophy');
  if (result.error || result.data?.some(trophy => trophy.earned) ||
      readExpeditionProgress(playerId) !== expeditionGoal) return result;
  const {error} = await client.rpc('complete_expedition');
  if (error) {
    console.error('Kunne ikke synkronisere The Expedition-trofæet.', error);
    return result;
  }
  return client.rpc('my_expedition_trophy');
}
