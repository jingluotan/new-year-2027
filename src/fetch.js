// A file over a line that may stumble: three tries before it counts as lost. `progress` gets the share that has arrived.
export async function fetchFile(url, progress) {
  for (let tries = 0; ; tries++) {
    try {
      const answer = await fetch(url)
      if (!answer.ok) throw Object.assign(new Error(`${url}: ${answer.status}`), { final: answer.status === 404 })
      const size = +answer.headers.get('content-length')
      if (!progress || !size || !answer.body) return new Uint8Array(await answer.arrayBuffer())
      const parts = [], reader = answer.body.getReader()
      let have = 0
      for (let part; !(part = await reader.read()).done;) { parts.push(part.value); have += part.value.length; progress(Math.min(1, have / size)) }
      const all = new Uint8Array(have)
      let at = 0
      for (const part of parts) { all.set(part, at); at += part.length }
      return all
    } catch (error) {
      if (tries === 2 || error.final) throw error
      await new Promise(done => setTimeout(done, 700 + 1800 * tries))
    }
  }
}
export const fetchJson = async url => JSON.parse(new TextDecoder().decode(await fetchFile(url)))
