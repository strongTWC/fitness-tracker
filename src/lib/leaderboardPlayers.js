// No new profile query or cross-member avatar exposure. Only the active account's own photo.
export function leaderboardPlayers(rows, userId, profileUserId, avatarPath, avatarUrl) {
  const ownAvatar = userId && profileUserId === userId && typeof avatarPath === 'string'
    && avatarPath.startsWith(userId + '/') ? avatarUrl || null : null
  return rows.map(row => {
    const isMe = row.user_id === userId
    return { id: row.user_id, name: row.display_name, pts: Number(row.points) || 0, isMe,
      avatarUrl: isMe ? ownAvatar : null }
  })
}
