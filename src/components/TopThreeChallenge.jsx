import React, { useState } from 'react'
import { Crown } from 'lucide-react'
import '../leaderboard-podium.css'

// เทียบด้วย isMe เท่านั้น (ห้ามเทียบจากชื่อ: ผู้เล่นคนอื่นอาจตั้งชื่อซ้ำกับเราได้)
const isMePlayer = (player) => Boolean(player.isMe)
const displayName = (player) => {
  const name = player.name?.trim() || 'ผู้เล่น'
  return isMePlayer(player) ? `${name} (คุณ)` : name
}
const pointsOf = (player) => Number(player.pts) || 0

function Avatar({ player, name, className }) {
  const [failedUrl, setFailedUrl] = useState(null)
  return player.avatarUrl && failedUrl !== player.avatarUrl
    ? <img src={player.avatarUrl} alt="" aria-hidden="true" className={className} loading="lazy" onError={() => setFailedUrl(player.avatarUrl)} />
    : <span aria-hidden="true" className={`${className} lb-initial`}>{name.charAt(0).toUpperCase()}</span>
}

export default function TopThreeChallenge({ players = [] }) {
  const sortedPlayers = [...players].sort((a, b) => {
    const scoreDifference = pointsOf(b) - pointsOf(a)
    if (scoreDifference) return scoreDifference
    return Number(isMePlayer(b)) - Number(isMePlayer(a))
  })
  const podiumIndexes = [1, 0, 2].filter((index) => sortedPlayers[index])
  const restPlayers = sortedPlayers.slice(3)
  const myIndex = sortedPlayers.findIndex(isMePlayer)
  const myPlayer = myIndex >= 0 ? sortedPlayers[myIndex] : null
  const ahead = myIndex > 0 ? sortedPlayers[myIndex - 1] : null
  const behind = myIndex === 0 ? sortedPlayers[1] : null
  const gap = myPlayer && ahead ? Math.max(0, pointsOf(ahead) - pointsOf(myPlayer)) : 0
  const lead = myPlayer && behind ? Math.max(0, pointsOf(myPlayer) - pointsOf(behind)) : 0

  return (
    <section className="lb-board" aria-label="กระดานผู้นำ">
      <div className="lb-podium" role="list" aria-label="ผู้นำ 3 อันดับแรก">
        {podiumIndexes.map((index) => {
          const player = sortedPlayers[index]
          const rank = index + 1
          const name = displayName(player)
          return <div role="listitem" key={player.id || `${name}-${rank}`} className={`lb-slot lb-slot-${rank} ${isMePlayer(player) ? 'lb-me' : ''}`} aria-label={`อันดับ ${rank} ${name}`}>
            {rank === 1 && <Crown className="lb-crown" size={18} aria-hidden="true" />}
            <div className="lb-avatar-wrap">
              <Avatar player={player} name={name} className="lb-avatar" />
              <span className="lb-rank-badge" aria-hidden="true">{rank}</span>
            </div>
            <p className="lb-slot-name" title={name}>{name}</p>
            <p className="lb-slot-pts">{pointsOf(player)} <small>PTS</small></p>
            <div className="lb-base" aria-hidden="true" />
          </div>
        })}
      </div>

      {restPlayers.length > 0 && <ol className="lb-list" start={4}>
        {restPlayers.map((player, index) => {
          const rank = index + 4
          const name = displayName(player)
          return <li className={`lb-row ${isMePlayer(player) ? 'lb-me' : ''}`} key={player.id || `${name}-${rank}`}>
            <span className="lb-row-rank" aria-label={`อันดับ ${rank}`}>{rank}</span>
            <Avatar player={player} name={name} className="lb-row-avatar" />
            <div className="lb-row-player">
              <p className="lb-row-name" title={name}>{name}</p>
              {player.gym && <p className="lb-row-gym" title={`สาขา: ${player.gym}`}>สาขา: {player.gym}</p>}
            </div>
            <span className="lb-row-pts">{pointsOf(player)}<small> PTS</small></span>
          </li>
        })}
      </ol>}

      {myPlayer && <div className="fit-rank-gap" role="status">{myIndex === 0 ? `คุณนำอันดับ #1 แล้ว (+${lead} PTS)` : `อันดับ #${myIndex + 1} — ขาดอีก ${gap} PTS เพื่อแซง ${ahead?.name || 'อันดับถัดไป'}`}</div>}
    </section>
  )
}
