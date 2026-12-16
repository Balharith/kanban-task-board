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
  { id: 'todo', title: 'To Do' },
  { id: 'in_progress', title: 'In Progress' },
  { id: 'in_review', title: 'In Review' },
  { id: 'done', title: 'Done' },
]

// A card you can pick up and drag
function TaskCard({ task, onDelete }) {
  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({ id: task.id })
  const style = transform ? { transform: `translate(${transform.x}px, ${transform.y}px)` } : undefined
  return (
    <div
      ref={setNodeRef}
      style={style}
      {...listeners}
      {...attributes}
      className={`card ${isDragging ? 'dragging' : ''}`}
    >
      <div className="card-top">
        <p className="card-title">{task.title}</p>
        <button
          className="delete-btn"
          aria-label="Delete task"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={() => onDelete(task.id)}
        >
          ✕
        </button>
      </div>
      <div className="card-meta">
        <span className={`badge ${task.priority}`}>{task.priority}</span>
        {task.due_date && <span>📅 {task.due_date}</span>}
      </div>
    </div>
  )
}

// A column you can drop cards into
function Column({ col, tasks, onDelete }) {
  const { setNodeRef, isOver } = useDroppable({ id: col.id })
  return (
    <section ref={setNodeRef} className={`column ${isOver ? 'over' : ''}`}>
      <h2>{col.title} <span className="count">{tasks.length}</span></h2>
      {tasks.length === 0 && <p className="empty">No tasks yet</p>}
      {tasks.map((task) => <TaskCard key={task.id} task={task} onDelete={onDelete} />)}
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

  // Drag starts only after the mouse moves 5px, so normal clicks still work
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }))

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
    if (!title.trim() || saving) return // ignore extra clicks while saving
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
    if (error) {
      setError(error.message)
      setTasks(previous)
    }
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
    if (error) {
      setError(error.message)
      setTasks(previous)
    }
  }

  if (loading) return <div className="center">Loading your board…</div>

  return (
    <div className="app">
      <header>
        <h1>Task Board</h1>
        <form className="add-form" onSubmit={addTask}>
          <input
            placeholder="What needs to be done?"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
          />
          <select value={priority} onChange={(e) => setPriority(e.target.value)}>
            <option value="low">Low</option>
            <option value="normal">Normal</option>
            <option value="high">High</option>
          </select>
          <input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
          <button type="submit" disabled={saving}>{saving ? 'Adding…' : 'Add task'}</button>
        </form>
      </header>

      {error && <div className="error">⚠️ {error}</div>}

      <DndContext sensors={sensors} onDragEnd={handleDragEnd}>
        <main className="board">
          {COLUMNS.map((col) => (
            <Column
              key={col.id}
              col={col}
              tasks={tasks.filter((t) => t.status === col.id)}
              onDelete={deleteTask}
            />
          ))}
        </main>
      </DndContext>
    </div>
  )
}

export default App