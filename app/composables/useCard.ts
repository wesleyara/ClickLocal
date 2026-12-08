import type { CardPriority } from '#shared/utils/workflow'

export interface CardComment {
  id: number
  cardId: number
  body: string
  adoCommentId: number | null
  /** null: written by the user; otherwise the agent that wrote it through the MCP. */
  actor: string | null
  createdAt: string
  updatedAt: string
}

export interface CardSubtask {
  id: number
  cardId: number
  title: string
  completed: boolean
  position: number
}

export interface CardTag {
  id: number
  boardId: number
  name: string
  color: string
}

export interface CardParentSummary {
  id: number
  title: string
}

export interface CardChildSummary {
  id: number
  title: string
  description: string | null
  dueDate: string | null
  archived: boolean
  columnId: number
  columnName: string
  columnColor: string | null
  tags: CardTag[]
  subtaskCount: number
  subtaskDoneCount: number
  childCount: number
  runningTimerStartedAt: string | null
  /** Earliest timer running below this child (any depth), or null. */
  childRunningTimerStartedAt: string | null
}

export interface CardAdoSummary {
  adoId: number
  project: string
  type: string
  state: string
  descriptionHtml: string | null
  url: string
  parentAdoId: number | null
  parentTitle: string | null
  parentType: string | null
  supportsCompletedWork: boolean
}

export interface CardDependencySummary {
  id: number
  title: string
  archived: boolean
  columnId: number
  boardId: number
  priority: CardPriority | null
  columnName: string
  columnColor: string
  category: string
  /** Still blocking: not archived and not in a "done" column. */
  open: boolean
}

export interface CardDependencies {
  blocked: boolean
  blockedBy: CardDependencySummary[]
  blocking: CardDependencySummary[]
}

export interface CardDetail {
  id: number
  columnId: number
  boardId: number | null
  title: string
  description: string | null
  position: number
  dueDate: string | null
  priority: CardPriority | null
  dependencies: CardDependencies
  archived: boolean
  comments: CardComment[]
  subtasks: CardSubtask[]
  tags: CardTag[]
  parent: CardParentSummary | null
  children: CardChildSummary[]
  ado: CardAdoSummary | null
  subtaskTime: { durationMs: number, runningSince: string | null }
}

export function useCard(id: Ref<number | null>) {
  const card = ref<CardDetail | null>(null)
  const pending = ref(false)
  // status code of the last failed load (e.g. 404 for a stale ?card= link), null when ok
  const loadError = ref<number | null>(null)

  /** `showPending: false` is a background refetch: no loading state, and a failure keeps what's on screen. */
  async function refresh(showPending = true) {
    if (!id.value) {
      card.value = null
      return
    }
    if (showPending) {
      loadError.value = null
      pending.value = true
    }
    try {
      card.value = await $fetch<CardDetail>(`/api/cards/${id.value}`)
    } catch (error) {
      if (!showPending) return
      card.value = null
      loadError.value = (error as { statusCode?: number }).statusCode ?? 500
    } finally {
      if (showPending) pending.value = false
    }
  }

  watch(id, () => refresh(), { immediate: true })

  async function saveDescription(description: string) {
    if (!card.value) return
    await $fetch(`/api/cards/${card.value.id}`, { method: 'PATCH', body: { description } })
    card.value.description = description
  }

  async function saveTitle(title: string) {
    if (!card.value) return
    await $fetch(`/api/cards/${card.value.id}`, { method: 'PATCH', body: { title } })
    card.value.title = title
  }

  async function addComment(body: string) {
    if (!card.value) return
    const comment = await $fetch<CardComment>(`/api/cards/${card.value.id}/comments`, {
      method: 'POST',
      body: { body }
    })
    card.value.comments.push(comment)
  }

  async function removeComment(commentId: number) {
    if (!card.value) return
    await $fetch(`/api/comments/${commentId}`, { method: 'DELETE' })
    card.value.comments = card.value.comments.filter(c => c.id !== commentId)
  }

  async function publishComment(commentId: number) {
    if (!card.value) return
    const result = await $fetch<{ dryRun: boolean, adoCommentId: number | null }>(`/api/comments/${commentId}/publish`, { method: 'POST' })
    if (!result.dryRun) {
      const comment = card.value.comments.find(c => c.id === commentId)
      if (comment) comment.adoCommentId = result.adoCommentId
    }
    return result
  }

  async function addSubtask(title: string) {
    if (!card.value) return
    const subtask = await $fetch<CardSubtask>(`/api/cards/${card.value.id}/subtasks`, {
      method: 'POST',
      body: { title }
    })
    card.value.subtasks.push(subtask)
  }

  async function toggleSubtask(subtaskId: number, completed: boolean) {
    if (!card.value) return
    await $fetch(`/api/subtasks/${subtaskId}`, { method: 'PATCH', body: { completed } })
    const subtask = card.value.subtasks.find(s => s.id === subtaskId)
    if (subtask) subtask.completed = completed
  }

  async function renameSubtask(subtaskId: number, title: string) {
    if (!card.value) return
    await $fetch(`/api/subtasks/${subtaskId}`, { method: 'PATCH', body: { title } })
    const subtask = card.value.subtasks.find(s => s.id === subtaskId)
    if (subtask) subtask.title = title
  }

  async function removeSubtask(subtaskId: number) {
    if (!card.value) return
    await $fetch(`/api/subtasks/${subtaskId}`, { method: 'DELETE' })
    card.value.subtasks = card.value.subtasks.filter(s => s.id !== subtaskId)
  }

  async function addTag(tag: CardTag) {
    if (!card.value) return
    await $fetch(`/api/cards/${card.value.id}/tags`, { method: 'POST', body: { tagId: tag.id } })
    card.value.tags.push(tag)
  }

  async function removeTag(tagId: number) {
    if (!card.value) return
    await $fetch(`/api/cards/${card.value.id}/tags/${tagId}`, { method: 'DELETE' })
    card.value.tags = card.value.tags.filter(t => t.id !== tagId)
  }

  async function setPriority(priority: CardPriority | null) {
    if (!card.value) return
    await $fetch(`/api/cards/${card.value.id}`, { method: 'PATCH', body: { priority } })
    card.value.priority = priority
  }

  async function setDueDate(dueDate: string | null) {
    if (!card.value) return
    await $fetch(`/api/cards/${card.value.id}`, { method: 'PATCH', body: { dueDate } })
    card.value.dueDate = dueDate
  }

  async function editComment(commentId: number, body: string) {
    if (!card.value) return
    const updated = await $fetch<CardComment>(`/api/comments/${commentId}`, { method: 'PATCH', body: { body } })
    const comment = card.value.comments.find(c => c.id === commentId)
    if (comment) Object.assign(comment, updated)
  }

  async function reorderSubtasks(ids: number[]) {
    if (!card.value) return
    const byId = new Map(card.value.subtasks.map(s => [s.id, s]))
    const ordered = ids.map(id => byId.get(id)).filter((s): s is CardSubtask => !!s)
    ordered.forEach((s, index) => {
      s.position = (index + 1) * 1000
    })
    card.value.subtasks = ordered
    await $fetch('/api/subtasks/reorder', { method: 'PATCH', body: ordered.map(s => ({ id: s.id, position: s.position })) })
  }

  async function addDependency(blockerId: number) {
    if (!card.value) return
    card.value.dependencies = await $fetch<CardDependencies>(`/api/cards/${card.value.id}/dependencies`, { method: 'POST', body: { blockerId } })
  }

  async function removeDependency(blockerId: number) {
    if (!card.value) return
    card.value.dependencies = await $fetch<CardDependencies>(`/api/cards/${card.value.id}/dependencies/${blockerId}`, { method: 'DELETE' })
  }

  async function setArchived(archived: boolean) {
    if (!card.value) return
    await $fetch(`/api/cards/${card.value.id}`, { method: 'PATCH', body: { archived } })
    card.value.archived = archived
  }

  async function uploadMedia(files: File[]) {
    if (!card.value) return []
    const formData = new FormData()
    for (const file of files) formData.append('files', file)
    const attachments = await $fetch<{ id: number, url: string, mimeType: string }[]>(`/api/cards/${card.value.id}/attachments`, {
      method: 'POST',
      body: formData
    })
    return attachments.map(a => ({
      url: a.url,
      alt: a.mimeType.startsWith('video/') ? 'video' : '',
      title: ''
    }))
  }

  async function addChildCard(title: string) {
    if (!card.value) return
    const child = await $fetch<{ id: number, title: string }>(`/api/cards/${card.value.id}/children`, {
      method: 'POST',
      body: { title }
    })
    card.value.children.push({
      id: child.id,
      title: child.title,
      description: null,
      dueDate: null,
      archived: false,
      runningTimerStartedAt: null,
      childRunningTimerStartedAt: null,
      // a new child starts in its parent's column
      columnId: card.value.columnId,
      columnName: useBoardStore().columns.find(c => c.id === card.value!.columnId)?.name ?? '',
      columnColor: useBoardStore().columns.find(c => c.id === card.value!.columnId)?.color ?? null,
      tags: [],
      subtaskCount: 0,
      subtaskDoneCount: 0,
      childCount: 0
    })
    return child
  }

  return {
    card,
    pending,
    loadError,
    refresh,
    saveDescription,
    saveTitle,
    addComment,
    removeComment,
    publishComment,
    addSubtask,
    toggleSubtask,
    renameSubtask,
    removeSubtask,
    addTag,
    removeTag,
    setArchived,
    setPriority,
    setDueDate,
    editComment,
    reorderSubtasks,
    addDependency,
    removeDependency,
    addChildCard,
    uploadMedia
  }
}
