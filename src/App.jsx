import { useEffect, useState } from 'react'
import {
  DndContext,
  PointerSensor,
  useSensor,
  useSensors,
  useDraggable,
  useDroppable,
} from '@dnd-kit/core'
import { supabase } from './supabaseClient'

const COLUMNS = [
  { id: 'todo', title: 'To Do', color: '#94a3b8' },
  { id: 'in_progress', title: 'In Progress', color: '#60a5fa' },
  { id: 'in_review', title: 'In Review', color: '#c084fc' },
  { id: 'done', title: 'Done', color: '#4ade80' },
]

// Today's date as YYYY-MM-DD in the user's own time zone
function todayString() {
  const d = new Date()
  d.setMinutes(d.getMinutes() - d.getTimezoneOffset())
  return d.toISOString().slice(0, 10)
}

// Works out the due-date label and color for a task
function dueInfo(task) {
  if (!task.due_date) return null
  const label = new Date(task.due_date + 'T00:00').toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
  })
  if (task.status === 'done') return { label, tone: 'muted' }
  const days = Math.round((new Date(task.due_date) - new Date(todayString())) / 86400000)
  if (days < 0) return { label: `Overdue · ${label}`, tone: 'overdue' }
  if (days === 0) return { label: 'Due today', tone: 'today' }
  if (days <= 2) return { label: `Due ${label}`, tone: 'soon' }
  return { label, tone: 'normal' }
}

// A card you can pick up and drag
function TaskCard({ task, onDelete }) {
  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({ id: task.id })
  const style = transform ? { transform: `translate(${transform.x}px, ${transform.y}px)` } : undefined
  const due = dueInfo(task)
  return (
    <article
      ref={setNodeRef}
      style={style}
      {...listeners}
      {...attributes}
      className={`card priority-${task.priority} ${isDragging ? 'dragging' : ''}`}
    >
      <div className="card-top">
        <p className="card-title">{task.title}</p>
        <button
          className="icon-btn"
          aria-label={`Delete ${task.title}`}
          onPointerDown={(e) => e.stopPropagation()}
          onClick={() => onDelete(task.id)}
        >
          ✕
        </button>
      </div>
      <div className="card-meta">
        <span className={`badge ${task.priority}`}>{task.priority}</span>
        {due && <span className={`due ${due.tone}`}>📅 {due.label}</span>}
      </div>
    </article>
  )
}

// A column you can drop cards into
function Column({ col, tasks, onDelete, emptyText }) {
  const { setNodeRef, isOver } = useDroppable({ id: col.id })
  return (
    <section ref={setNodeRef} className={`column ${isOver ? 'over' : ''}`}>
      <div className="column-head">
        <span className="dot" style={{ background: col.color }} />
        <h2>{col.title}</h2>
        <span className="count">{tasks.length}</span>
      </div>
      {tasks.length === 0 && <div className="empty">{emptyText}</div>}
      {tasks.map((task) => (
        <TaskCard key={task.id} task={task} onDelete={onDelete} />
      ))}
    </section>
  )
}

function App() {
  const [tasks, setTasks] = useState([])
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(null)
  const [title, setTitle] = useState('')
  const [priority, setPriority] = useState('normal')
  const [dueDate, setDueDate] = useState('')
  const [search, setSearch] = useState('')
  const [priorityFilter, setPriorityFilter] = useState('all')

  // Drag starts only after the mouse moves 5px, so normal clicks still work
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }))

  // 1) Sign in as a guest, 2) load this guest's tasks
  useEffect(() => {
    async function start() {
      const { data: { session } } = await supabase.auth.getSession()
      if (!session) {
        const { error } = await supabase.auth.signInAnonymously()
        if (error) { setError(error.message); setLoading(false); return }
      }
      const { data, error } = await supabase.from('tasks').select('*').order('created_at')
      if (error) setError(error.message)
      else setTasks(data)
      setLoading(false)
    }
    start()
  }, [])

  async function addTask(e) {
    e.preventDefault()
    if (!title.trim() || saving) return
    setSaving(true)
    const { data, error } = await supabase
      .from('tasks')
      .insert({ title: title.trim(), priority, due_date: dueDate || null })
      .select()
      .single()
    setSaving(false)
    if (error) { setError(error.message); return }
    setTasks((prev) => [...prev, data])
    setTitle('')
    setPriority('normal')
    setDueDate('')
  }

  // Remove from screen right away; put it back if Supabase says no
  async function deleteTask(id) {
    const previous = tasks
    setTasks(tasks.filter((t) => t.id !== id))
    const { error } = await supabase.from('tasks').delete().eq('id', id)
    if (error) { setError(error.message); setTasks(previous) }
  }

  // Move the card on screen right away, then save the new status
  async function handleDragEnd({ active, over }) {
    if (!over) return
    const task = tasks.find((t) => t.id === active.id)
    const newStatus = over.id
    if (!task || task.status === newStatus) return
    const previous = tasks
    setTasks(tasks.map((t) => (t.id === task.id ? { ...t, status: newStatus } : t)))
    const { error } = await supabase.from('tasks').update({ status: newStatus }).eq('id', task.id)
    if (error) { setError(error.message); setTasks(previous) }
  }

  // Search + priority filter
  const query = search.trim().toLowerCase()
  const filtering = query !== '' || priorityFilter !== 'all'
  const visibleTasks = tasks.filter(
    (t) =>
      t.title.toLowerCase().includes(query) &&
      (priorityFilter === 'all' || t.priority === priorityFilter)
  )

  // Board stats
  const doneCount = tasks.filter((t) => t.status === 'done').length
  const inProgressCount = tasks.filter((t) => t.status === 'in_progress').length
  const overdueCount = tasks.filter((t) => dueInfo(t)?.tone === 'overdue').length
  const percent = tasks.length ? Math.round((doneCount / tasks.length) * 100) : 0

  if (loading) {
    return (
      <div className="center">
        <div className="spinner" />
        <p>Loading your board…</p>
      </div>
    )
  }

  return (
    <div className="app">
      <header className="topbar">
        <div>
          <h1>Task Board</h1>
          <p className="subtitle">Plan, track and finish your work.</p>
        </div>
        <span className="guest-pill">👤 Guest session · your tasks are private</span>
      </header>

      <section className="stats">
        <div className="stat">
          <div className="stat-label">Total tasks</div>
          <div className="stat-value">{tasks.length}</div>
        </div>
        <div className="stat">
          <div className="stat-label">In progress</div>
          <div className="stat-value">{inProgressCount}</div>
        </div>
        <div className="stat">
          <div className="stat-label">Completed</div>
          <div className="stat-value">{percent}%</div>
          <div className="progress"><span style={{ width: `${percent}%` }} /></div>
        </div>
        <div className="stat">
          <div className="stat-label">Overdue</div>
          <div className={`stat-value ${overdueCount ? 'danger' : ''}`}>{overdueCount}</div>
        </div>
      </section>

      <form className="panel" onSubmit={addTask}>
        <input
          className="grow"
          placeholder="Add a new task…"
          maxLength={120}
          value={title}
          onChange={(e) => setTitle(e.target.value)}
        />
        <select value={priority} onChange={(e) => setPriority(e.target.value)}>
          <option value="low">Low priority</option>
          <option value="normal">Normal priority</option>
          <option value="high">High priority</option>
        </select>
        <input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
        <button className="btn" type="submit" disabled={saving}>
          {saving ? 'Adding…' : '+ Add task'}
        </button>
      </form>

      <div className="panel">
        <input
          className="grow"
          type="search"
          placeholder="🔍 Search tasks…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <select value={priorityFilter} onChange={(e) => setPriorityFilter(e.target.value)}>
          <option value="all">All priorities</option>
          <option value="high">High</option>
          <option value="normal">Normal</option>
          <option value="low">Low</option>
        </select>
        {filtering && (
          <button
            type="button"
            className="btn btn-ghost"
            onClick={() => { setSearch(''); setPriorityFilter('all') }}
          >
            Clear filters
          </button>
        )}
      </div>

      {error && (
        <div className="error" role="alert">
          <span>⚠️ {error}</span>
          <button className="icon-btn" aria-label="Dismiss error" onClick={() => setError(null)}>✕</button>
        </div>
      )}

      <DndContext sensors={sensors} onDragEnd={handleDragEnd}>
        <main className="board">
          {COLUMNS.map((col) => (
            <Column
              key={col.id}
              col={col}
              tasks={visibleTasks.filter((t) => t.status === col.id)}
              onDelete={deleteTask}
              emptyText={filtering ? 'No matching tasks' : 'Drop tasks here'}
            />
          ))}
        </main>
      </DndContext>
    </div>
  )
}

export default App