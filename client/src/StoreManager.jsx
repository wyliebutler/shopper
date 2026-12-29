import { useState, useEffect } from 'react'
import { Plus, Trash2, X, Pencil, Check } from 'lucide-react'

const PRESET_COLORS = [
    '#38bdf8', // Sky
    '#4ade80', // Emerald
    '#fbbf24', // Amber
    '#f472b6', // Pink
    '#a78bfa', // Violet
    '#fb923c', // Orange
    '#2dd4bf', // Teal
    '#f87171'  // Coral
]

function pickNextColor(stores) {
    const used = new Set((stores || []).map(s => (s.color || '').toLowerCase()))
    return PRESET_COLORS.find(c => !used.has(c.toLowerCase())) || PRESET_COLORS[stores.length % PRESET_COLORS.length]
}

export default function StoreManager({ show, onClose, stores, onAddStore, onUpdateStore, onDeleteStore }) {
    const [newStoreName, setNewStoreName] = useState('')
    const [newStoreColor, setNewStoreColor] = useState('#38bdf8')
    const [editingStoreId, setEditingStoreId] = useState(null)
    const [editName, setEditName] = useState('')
    const [editColor, setEditColor] = useState('#38bdf8')

    useEffect(() => {
        if (show) {
            setNewStoreColor(pickNextColor(stores))
        }
    }, [show, stores.length])

    useEffect(() => {
        if (!show) return
        const onKeyDown = (e) => {
            if (e.key === 'Escape') onClose()
        }
        window.addEventListener('keydown', onKeyDown)
        return () => window.removeEventListener('keydown', onKeyDown)
    }, [show, onClose])

    if (!show) return null

    const handleSubmit = async (e) => {
        e.preventDefault()
        if (!newStoreName.trim()) return

        const success = await onAddStore(newStoreName.trim(), newStoreColor)
        if (success) {
            setNewStoreName('')
        }
    }

    const startEdit = (store) => {
        setEditingStoreId(store.id)
        setEditName(store.name)
        setEditColor(store.color || '#38bdf8')
    }

    const saveEdit = async (id) => {
        if (!editName.trim()) return
        const ok = await onUpdateStore(id, editName.trim(), editColor)
        if (ok) {
            setEditingStoreId(null)
        }
    }

    return (
        <div className="modal-backdrop" onClick={onClose}>
            <div className="modal-panel" onClick={(e) => e.stopPropagation()}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
                    <h3 style={{ margin: 0, color: 'white' }}>Manage Stores</h3>
                    <button type="button" onClick={onClose} className="btn-icon" aria-label="Close">
                        <X size={20} />
                    </button>
                </div>

                <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '10px', marginBottom: '14px' }}>
                    <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                        <input
                            type="text"
                            value={newStoreName}
                            onChange={e => setNewStoreName(e.target.value)}
                            placeholder="Add store (e.g. Costco, Sobeys)..."
                            style={{ flex: 1, minWidth: 0, padding: '10px 12px' }}
                            autoFocus
                        />
                        <button
                            type="submit"
                            className="btn-primary"
                            disabled={!newStoreName.trim()}
                            style={{ padding: '0 14px', height: '40px', flexShrink: 0 }}
                        >
                            <Plus size={18} />
                        </button>
                    </div>

                    <div className="color-swatch-row">
                        {PRESET_COLORS.map(color => (
                            <button
                                key={color}
                                type="button"
                                className={`color-swatch ${newStoreColor.toLowerCase() === color.toLowerCase() ? 'active' : ''}`}
                                style={{ background: color }}
                                onClick={() => setNewStoreColor(color)}
                                title={color}
                            />
                        ))}
                        <label className="color-custom-label" title="Custom color">
                            <input
                                type="color"
                                value={newStoreColor}
                                onChange={e => setNewStoreColor(e.target.value)}
                            />
                            <span>•••</span>
                        </label>
                    </div>
                </form>

                <ul className="store-manager-list">
                    {stores.map(store => (
                        <li key={store.id} className="store-manager-item">
                            {editingStoreId === store.id ? (
                                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', width: '100%' }}>
                                    <div style={{ display: 'flex', gap: '6px', alignItems: 'center' }}>
                                        <input
                                            type="text"
                                            value={editName}
                                            onChange={e => setEditName(e.target.value)}
                                            onKeyDown={e => {
                                                if (e.key === 'Enter') saveEdit(store.id)
                                                if (e.key === 'Escape') setEditingStoreId(null)
                                            }}
                                            style={{ flex: 1, minWidth: 0, padding: '6px 10px', fontSize: '0.9rem' }}
                                            autoFocus
                                        />
                                        <button type="button" onClick={() => saveEdit(store.id)} className="btn-icon" style={{ color: '#4ade80' }}>
                                            <Check size={17} />
                                        </button>
                                        <button type="button" onClick={() => setEditingStoreId(null)} className="btn-icon" style={{ color: '#f87171' }}>
                                            <X size={17} />
                                        </button>
                                    </div>
                                    <div className="color-swatch-row">
                                        {PRESET_COLORS.map(color => (
                                            <button
                                                key={color}
                                                type="button"
                                                className={`color-swatch small ${editColor.toLowerCase() === color.toLowerCase() ? 'active' : ''}`}
                                                style={{ background: color }}
                                                onClick={() => setEditColor(color)}
                                            />
                                        ))}
                                    </div>
                                </div>
                            ) : (
                                <>
                                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                                        <span className="chip-dot" style={{ background: store.color, width: '10px', height: '10px' }} />
                                        <span style={{ color: store.color, fontWeight: 600 }}>{store.name}</span>
                                    </div>
                                    <div style={{ display: 'flex', gap: '4px' }}>
                                        <button
                                            type="button"
                                            onClick={() => startEdit(store)}
                                            className="btn-icon"
                                            style={{ padding: '5px' }}
                                            title="Edit store"
                                        >
                                            <Pencil size={15} />
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => onDeleteStore(store.id)}
                                            className="btn-icon btn-delete"
                                            style={{ padding: '5px' }}
                                            title="Delete store"
                                        >
                                            <Trash2 size={15} />
                                        </button>
                                    </div>
                                </>
                            )}
                        </li>
                    ))}
                    {stores.length === 0 && (
                        <li style={{ opacity: 0.55, textAlign: 'center', fontSize: '0.9rem', padding: '12px 0' }}>
                            No stores yet. Add your regular shops above!
                        </li>
                    )}
                </ul>
            </div>
        </div>
    )
}
