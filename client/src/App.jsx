import { useState, useEffect, useRef, useMemo } from 'react'
import { LogOut, RefreshCcw, Store, ShoppingBag, Plus, RotateCcw, Sparkles } from 'lucide-react'
import { io } from 'socket.io-client'
import Login from './Login'
import BarcodeScanner from './BarcodeScanner'
import StoreManager from './StoreManager'
import AddForm from './AddForm'
import ItemCard from './ItemCard'

function normalizeText(text) {
    return String(text || '').trim().replace(/\s+/g, ' ').toLowerCase()
}

function sortItems(list) {
    return [...list].sort((a, b) => {
        const compDiff = (a.completed ? 1 : 0) - (b.completed ? 1 : 0)
        if (compDiff !== 0) return compDiff
        return (b.id || 0) - (a.id || 0)
    })
}

function App() {
    const [items, setItems] = useState([])
    const [inputValue, setInputValue] = useState('')
    const [inputQuantity, setInputQuantity] = useState(1)
    const [selectedStore, setSelectedStore] = useState('')
    const [storeManuallyLocked, setStoreManuallyLocked] = useState(false)
    const [stores, setStores] = useState([])
    const [suggestions, setSuggestions] = useState([])
    const [showStoreManager, setShowStoreManager] = useState(false)
    const [activeFilter, setActiveFilter] = useState('All')
    const [loading, setLoading] = useState(true)
    const [uploading, setUploading] = useState(false)
    const [editingId, setEditingId] = useState(null)
    const [editText, setEditText] = useState('')
    const [editQuantity, setEditQuantity] = useState(1)
    const [token, setToken] = useState(() => localStorage.getItem('shopper_token') || localStorage.getItem('todo_token'))
    const [isListening, setIsListening] = useState(false)
    const [showScanner, setShowScanner] = useState(false)
    const [isStoreMode, setIsStoreMode] = useState(false)
    const [showQuickAddInStoreMode, setShowQuickAddInStoreMode] = useState(false)
    const [isAiEnabled, setIsAiEnabled] = useState(true)
    const [undoState, setUndoState] = useState(null)

    const fileInputRef = useRef(null)
    const inputRef = useRef(null)
    const undoTimerRef = useRef(null)

    useEffect(() => {
        if (!token) return

        fetchItems()
        fetchStores()
        fetchConfig()
        fetchSuggestions()

        const socket = io({
            auth: { token }
        })

        socket.on('connect_error', (err) => {
            if (err?.message === 'Invalid token' || err?.message === 'Authentication required') {
                handleLogout()
            }
        })

        socket.on('item_added', (newItem) => {
            setItems(prevItems => {
                if (prevItems.some(i => i.id === newItem.id)) return prevItems
                return sortItems([newItem, ...prevItems])
            })
        })

        socket.on('item_updated', (updatedData) => {
            setItems(prevItems => sortItems(prevItems.map(item => {
                if (item.id === updatedData.id) {
                    return {
                        ...item,
                        ...(updatedData.text !== undefined ? { text: updatedData.text } : {}),
                        ...(updatedData.quantity !== undefined ? { quantity: updatedData.quantity } : {}),
                        ...(updatedData.completed !== undefined ? { completed: updatedData.completed } : {}),
                        ...(updatedData.store_id !== undefined ? { store_id: updatedData.store_id } : {}),
                        ...(updatedData.image_path !== undefined ? { image_path: updatedData.image_path } : {})
                    }
                }
                return item
            })))
        })

        socket.on('item_deleted', (id) => {
            setItems(prevItems => prevItems.filter(item => item.id !== id))
        })

        socket.on('items_cleared', () => {
            setItems(prevItems => prevItems.filter(item => !item.completed))
        })

        socket.on('store_added', (newStore) => {
            setStores(prev => {
                if (prev.some(s => s.id === newStore.id)) return prev
                return [...prev, newStore].sort((a, b) => a.name.localeCompare(b.name))
            })
        })

        socket.on('store_updated', (updatedStore) => {
            setStores(prev =>
                prev.map(s => (s.id === updatedStore.id ? updatedStore : s))
                    .sort((a, b) => a.name.localeCompare(b.name))
            )
        })

        socket.on('store_deleted', (id) => {
            setStores(prev => prev.filter(s => s.id !== id))
            // Immediately move affected items to General List in client state too
            setItems(prev => prev.map(item => (item.store_id === id ? { ...item, store_id: null } : item)))
            setActiveFilter(prev => (prev === id.toString() ? 'All' : prev))
            setSelectedStore(prev => (prev === id.toString() ? '' : prev))
        })

        return () => {
            socket.disconnect()
        }
    }, [token])

    const handleApiError = (status) => {
        if (status === 401 || status === 403) {
            handleLogout()
        }
    }

    const vibrate = (pattern) => {
        if (navigator.vibrate) {
            navigator.vibrate(pattern)
        }
    }

    const showUndo = (label, deletedItems) => {
        if (!deletedItems || deletedItems.length === 0) return
        if (undoTimerRef.current) clearTimeout(undoTimerRef.current)
        setUndoState({ label, items: deletedItems })
        undoTimerRef.current = setTimeout(() => {
            setUndoState(null)
        }, 5500)
    }

    const handleUndo = async () => {
        if (!undoState?.items?.length) return
        const toRestore = undoState.items
        if (undoTimerRef.current) clearTimeout(undoTimerRef.current)
        setUndoState(null)
        try {
            const res = await fetch('/api/items/restore', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${token}`
                },
                body: JSON.stringify({ items: toRestore })
            })
            if (res.ok) {
                vibrate(30)
            } else {
                handleApiError(res.status)
            }
        } catch (error) {
            console.error('Error restoring items:', error)
        }
    }

    const handleLogin = (newToken) => {
        localStorage.setItem('shopper_token', newToken)
        localStorage.removeItem('todo_token')
        setToken(newToken)
    }

    const handleLogout = () => {
        localStorage.removeItem('shopper_token')
        localStorage.removeItem('todo_token')
        setToken(null)
        setItems([])
    }

    const fetchItems = async () => {
        try {
            const res = await fetch('/api/items', {
                headers: { 'Authorization': `Bearer ${token}` }
            })
            if (res.ok) {
                const data = await res.json()
                setItems(sortItems(data))
            } else {
                handleApiError(res.status)
            }
        } catch (error) {
            console.error('Error fetching items:', error)
        } finally {
            setLoading(false)
        }
    }

    const fetchStores = async () => {
        try {
            const res = await fetch('/api/stores', {
                headers: { 'Authorization': `Bearer ${token}` }
            })
            if (res.ok) {
                const data = await res.json()
                setStores(data)
            }
        } catch (error) {
            console.error('Error fetching stores:', error)
        }
    }

    const fetchConfig = async () => {
        try {
            const res = await fetch('/api/config', {
                headers: { 'Authorization': `Bearer ${token}` }
            })
            if (res.ok) {
                const data = await res.json()
                setIsAiEnabled(data.aiEnabled)
            }
        } catch (error) {
            console.error('Error fetching config:', error)
        }
    }

    const fetchSuggestions = async () => {
        try {
            const res = await fetch('/api/suggestions', {
                headers: { 'Authorization': `Bearer ${token}` }
            })
            if (res.ok) {
                const data = await res.json()
                setSuggestions(data)
            }
        } catch (error) {
            console.error('Error fetching suggestions:', error)
        }
    }

    const forceRefresh = () => {
        setLoading(true)
        fetchItems()
        fetchStores()
        fetchConfig()
        fetchSuggestions()
    }

    // Determine whether the active filter locks the target store
    const isFilterLockedStore = activeFilter !== 'All'

    // Smart auto-store lookup when user hasn't manually locked a store chip in 'All' view
    const rememberedStoreForInput = useMemo(() => {
        if (isFilterLockedStore || storeManuallyLocked) return null
        const norm = normalizeText(inputValue)
        if (!norm) return null
        const exact = suggestions.find(s => s.normalized_text === norm && s.store_id)
        if (exact && stores.some(st => st.id === exact.store_id)) {
            return exact.store_id.toString()
        }
        return null
    }, [inputValue, isFilterLockedStore, storeManuallyLocked, suggestions, stores])

    const effectiveStoreId = useMemo(() => {
        if (activeFilter !== 'All') {
            return activeFilter === 'none' ? '' : activeFilter
        }
        if (storeManuallyLocked) {
            return selectedStore
        }
        return rememberedStoreForInput || ''
    }, [activeFilter, storeManuallyLocked, selectedStore, rememberedStoreForInput])

    const isStoreAutoMatched = !isFilterLockedStore && !storeManuallyLocked && Boolean(rememberedStoreForInput)

    const handleSelectFilter = (nextFilter) => {
        setActiveFilter(nextFilter)
        if (nextFilter !== 'All' && nextFilter !== 'none') {
            setSelectedStore(nextFilter)
            setStoreManuallyLocked(true)
        } else if (nextFilter === 'none') {
            setSelectedStore('')
            setStoreManuallyLocked(true)
        } else {
            setSelectedStore('')
            setStoreManuallyLocked(false)
        }
    }

    const handleSelectStoreChip = (storeIdStr) => {
        if (storeManuallyLocked && selectedStore === storeIdStr) {
            // Tapping an already-locked store chip unlocks back to smart Auto/General
            setSelectedStore('')
            setStoreManuallyLocked(false)
        } else {
            setSelectedStore(storeIdStr)
            setStoreManuallyLocked(true)
        }
    }

    // Quick-add suggestions: exclude items already uncompleted on the list
    const quickSuggestions = useMemo(() => {
        const activeTexts = new Set(
            items.filter(i => !i.completed).map(i => normalizeText(i.text))
        )
        const query = normalizeText(inputValue)
        const available = suggestions.filter(s => !activeTexts.has(s.normalized_text))

        if (!query) {
            return available.slice(0, 6)
        }
        return available
            .filter(s => s.normalized_text.includes(query))
            .slice(0, 6)
    }, [suggestions, items, inputValue])

    const upsertLocalItem = (savedItem) => {
        if (!savedItem || !savedItem.id) return
        setItems(prev => {
            const exists = prev.some(i => i.id === savedItem.id)
            if (exists) {
                return sortItems(prev.map(i => (i.id === savedItem.id ? { ...i, ...savedItem } : i)))
            }
            return sortItems([savedItem, ...prev])
        })
    }

    const createOrReactivateSingleItem = async (rawText, targetStoreId, allowAutoStore = false, qty = 1) => {
        const clean = String(rawText || '').trim()
        if (!clean) return false

        const res = await fetch('/api/items', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${token}`
            },
            body: JSON.stringify({
                text: clean,
                quantity: qty,
                store_id: targetStoreId ? Number(targetStoreId) : null,
                autoStore: allowAutoStore
            })
        })
        if (res.ok) {
            const saved = await res.json().catch(() => null)
            if (saved) upsertLocalItem(saved)
            vibrate(40)
            fetchSuggestions()
            return true
        }
        handleApiError(res.status)
        return false
    }

    const addItem = async () => {
        const raw = inputValue.trim()
        if (!raw) return

        // Support pasting multi-line lists or semicolon-separated items in 1 click
        const parts = raw
            .split(/\r?\n|;/)
            .map(s => s.trim().replace(/^[-•*]\s*/, ''))
            .filter(Boolean)

        const useAutoStore = !isFilterLockedStore && !storeManuallyLocked

        if (parts.length > 1) {
            try {
                const res = await fetch('/api/items', {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json',
                        'Authorization': `Bearer ${token}`
                    },
                    body: JSON.stringify({
                        items: parts.map(text => ({
                            text,
                            quantity: inputQuantity,
                            store_id: effectiveStoreId ? Number(effectiveStoreId) : null,
                            autoStore: useAutoStore
                        }))
                    })
                })
                if (res.ok) {
                    const data = await res.json().catch(() => ({}))
                    if (Array.isArray(data.items)) {
                        data.items.forEach(upsertLocalItem)
                    }
                    setInputValue('')
                    setInputQuantity(1)
                    vibrate(50)
                    fetchSuggestions()
                    inputRef.current?.focus()
                } else {
                    handleApiError(res.status)
                }
            } catch (err) {
                console.error('Error batch adding items:', err)
            }
            return
        }

        try {
            const success = await createOrReactivateSingleItem(
                parts[0],
                effectiveStoreId,
                useAutoStore,
                inputQuantity
            )
            if (success) {
                setInputValue('')
                setInputQuantity(1)
                // Notice: we intentionally keep selectedStore sticky if manually chosen!
                inputRef.current?.focus()
            }
        } catch (error) {
            console.error('Error adding item:', error)
        }
    }

    const handleQuickAddSuggestion = async (sug) => {
        const targetStore = (isFilterLockedStore || storeManuallyLocked)
            ? effectiveStoreId
            : (sug.store_id ? sug.store_id.toString() : '')
        const ok = await createOrReactivateSingleItem(sug.text, targetStore, false)
        if (ok && normalizeText(inputValue)) {
            setInputValue('')
        }
    }

    const handleDismissSuggestion = async (normalizedText) => {
        setSuggestions(prev => prev.filter(s => s.normalized_text !== normalizedText))
        try {
            await fetch('/api/suggestions', {
                method: 'DELETE',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${token}`
                },
                body: JSON.stringify({ text: normalizedText })
            })
        } catch (err) {
            console.error('Error removing suggestion:', err)
        }
    }

    const handleImageUpload = async (e) => {
        const file = e.target.files?.[0]
        if (!file) return

        setUploading(true)
        const formData = new FormData()
        formData.append('image', file)
        if (effectiveStoreId) {
            formData.append('store_id', effectiveStoreId)
        }

        try {
            const res = await fetch('/api/upload', {
                method: 'POST',
                headers: { 'Authorization': `Bearer ${token}` },
                body: formData
            })
            if (!res.ok) {
                handleApiError(res.status)
            } else {
                vibrate(40)
            }
        } catch (error) {
            console.error('Error uploading image:', error)
        } finally {
            setUploading(false)
            if (fileInputRef.current) {
                fileInputRef.current.value = ''
            }
        }
    }

    const toggleComplete = async (id, currentStatus) => {
        // Optimistic toggle for snappy zero-lag feel
        const nextStatus = !currentStatus
        setItems(prev => sortItems(prev.map(i => (i.id === id ? { ...i, completed: nextStatus ? 1 : 0 } : i))))
        vibrate(isStoreMode ? [25, 25] : 12)

        try {
            const res = await fetch(`/api/items/${id}`, {
                method: 'PUT',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${token}`
                },
                body: JSON.stringify({ completed: nextStatus })
            })
            if (!res.ok) {
                handleApiError(res.status)
                fetchItems()
            }
        } catch (error) {
            console.error('Error updating item:', error)
            fetchItems()
        }
    }

    const quickChangeItemStore = async (id, newStoreId) => {
        setItems(prev => prev.map(i => (i.id === id ? { ...i, store_id: newStoreId } : i)))
        vibrate(15)
        try {
            const res = await fetch(`/api/items/${id}`, {
                method: 'PUT',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${token}`
                },
                body: JSON.stringify({ store_id: newStoreId })
            })
            if (res.ok) {
                fetchSuggestions()
            } else {
                handleApiError(res.status)
                fetchItems()
            }
        } catch (err) {
            console.error('Error moving item to store:', err)
            fetchItems()
        }
    }

    const deleteItem = async (id) => {
        const target = items.find(i => i.id === id)
        try {
            const res = await fetch(`/api/items/${id}`, {
                method: 'DELETE',
                headers: { 'Authorization': `Bearer ${token}` }
            })
            if (res.ok) {
                const data = await res.json().catch(() => ({}))
                vibrate([20, 40])
                showUndo(`Deleted "${target?.text || 'item'}"`, [data.deletedItem || target].filter(Boolean))
            } else {
                handleApiError(res.status)
            }
        } catch (error) {
            console.error('Error deleting item:', error)
        }
    }

    const changeItemQuantity = async (id, nextQty) => {
        const clamped = Math.max(1, Math.min(99, Number(nextQty) || 1))
        setItems(prev => prev.map(i => (i.id === id ? { ...i, quantity: clamped } : i)))
        vibrate(10)
        try {
            const res = await fetch(`/api/items/${id}`, {
                method: 'PUT',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${token}`
                },
                body: JSON.stringify({ quantity: clamped })
            })
            if (!res.ok) {
                handleApiError(res.status)
                fetchItems()
            }
        } catch (err) {
            console.error('Error updating quantity:', err)
            fetchItems()
        }
    }

    const startEdit = (item) => {
        setEditingId(item.id)
        setEditText(item.text)
        setEditQuantity(Math.max(1, Number(item.quantity) || 1))
    }

    const cancelEdit = () => {
        setEditingId(null)
        setEditText('')
        setEditQuantity(1)
    }

    const saveEdit = async (id) => {
        if (!editText.trim()) return
        try {
            const res = await fetch(`/api/items/${id}`, {
                method: 'PUT',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${token}`
                },
                body: JSON.stringify({ text: editText.trim(), quantity: editQuantity })
            })
            if (res.ok) {
                const data = await res.json().catch(() => ({}))
                if (data.item) upsertLocalItem(data.item)
                setEditingId(null)
                setEditText('')
                setEditQuantity(1)
                fetchSuggestions()
            } else {
                handleApiError(res.status)
            }
        } catch (error) {
            console.error('Error updating item text:', error)
        }
    }

    const clearCompleted = async () => {
        const completedSnapshot = items.filter(i => i.completed)
        try {
            const res = await fetch('/api/items/completed', {
                method: 'DELETE',
                headers: { 'Authorization': `Bearer ${token}` }
            })
            if (res.ok) {
                const data = await res.json().catch(() => ({}))
                vibrate(40)
                const deletedList = data.deletedItems?.length ? data.deletedItems : completedSnapshot
                showUndo(`Cleared ${deletedList.length} completed item${deletedList.length === 1 ? '' : 's'}`, deletedList)
            } else {
                handleApiError(res.status)
            }
        } catch (error) {
            console.error('Error clearing completed items:', error)
        }
    }

    const handleAddStore = async (name, color) => {
        try {
            const res = await fetch('/api/stores', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${token}`
                },
                body: JSON.stringify({ name, color })
            })
            if (res.ok) {
                vibrate(30)
                return true
            }
            handleApiError(res.status)
        } catch (error) {
            console.error('Error adding store:', error)
        }
        return false
    }

    const handleUpdateStore = async (id, name, color) => {
        try {
            const res = await fetch(`/api/stores/${id}`, {
                method: 'PUT',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${token}`
                },
                body: JSON.stringify({ name, color })
            })
            if (res.ok) {
                vibrate(25)
                return true
            }
            handleApiError(res.status)
        } catch (error) {
            console.error('Error updating store:', error)
        }
        return false
    }

    const deleteStore = async (id) => {
        try {
            const res = await fetch(`/api/stores/${id}`, {
                method: 'DELETE',
                headers: { 'Authorization': `Bearer ${token}` }
            })
            if (res.ok) {
                vibrate([20, 40])
            } else {
                handleApiError(res.status)
            }
        } catch (error) {
            console.error('Error deleting store:', error)
        }
    }

    const handleVoiceInput = () => {
        if (!('webkitSpeechRecognition' in window) && !('SpeechRecognition' in window)) {
            alert('Voice input is not supported in this browser.')
            return
        }

        const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition
        const recognition = new SpeechRecognition()

        recognition.continuous = false
        recognition.interimResults = false
        recognition.lang = 'en-US'

        recognition.onstart = () => setIsListening(true)
        recognition.onend = () => setIsListening(false)

        recognition.onresult = async (event) => {
            const transcript = event.results[0][0].transcript
            const useAutoStore = !isFilterLockedStore && !storeManuallyLocked
            await createOrReactivateSingleItem(transcript, effectiveStoreId, useAutoStore)
        }

        recognition.start()
    }

    const handleBarcodeDetected = async (code) => {
        setShowScanner(false)
        const useAutoStore = !isFilterLockedStore && !storeManuallyLocked
        try {
            const res = await fetch(`https://world.openfoodfacts.org/api/v0/product/${code}.json`)
            const data = await res.json()

            let productName = code
            if (data.status === 1 && data.product && data.product.product_name) {
                productName = data.product.product_name
            }

            await createOrReactivateSingleItem(productName, effectiveStoreId, useAutoStore)
        } catch (error) {
            console.error('Error looking up barcode:', error)
            await createOrReactivateSingleItem(code, effectiveStoreId, useAutoStore)
        }
    }

    // Counts of remaining (uncompleted) items per filter
    const storeCounts = useMemo(() => {
        const counts = { all: 0, none: 0 }
        for (const item of items) {
            if (!item.completed) {
                counts.all += 1
                if (!item.store_id) {
                    counts.none += 1
                } else {
                    counts[item.store_id] = (counts[item.store_id] || 0) + 1
                }
            }
        }
        return counts
    }, [items])

    const hasGeneralItems = useMemo(() => items.some(i => !i.store_id), [items])

    const groupedItems = useMemo(() => {
        const filteredItems = items.filter(item => {
            if (activeFilter === 'All') return true
            if (activeFilter === 'none') return !item.store_id
            return item.store_id && item.store_id.toString() === activeFilter
        })

        const groups = []
        const noStoreItems = filteredItems.filter(item => !item.store_id)
        if (noStoreItems.length > 0) {
            groups.push({ id: 'none', name: 'General List', color: '#e2e8f0', items: noStoreItems })
        }

        const storeGroups = stores
            .map(store => ({
                ...store,
                items: filteredItems.filter(item => item.store_id === store.id)
            }))
            .filter(g => g.items.length > 0)

        groups.push(...storeGroups)
        return groups
    }, [items, stores, activeFilter])

    const completedCount = useMemo(() => items.filter(i => i.completed).length, [items])

    if (!token) return <Login onLogin={handleLogin} />

    return (
        <div className={`glass-container ${isStoreMode ? 'store-mode' : ''}`}>
            <header className="app-header">
                <div style={{ display: 'flex', alignItems: 'baseline', gap: '8px' }}>
                    <h1 className="app-title">Shopper</h1>
                    <span className="version-badge">v2.5</span>
                </div>
                <div className="header-actions">
                    <button
                        type="button"
                        onClick={() => {
                            setIsStoreMode(prev => !prev)
                            setShowQuickAddInStoreMode(false)
                        }}
                        className={`shop-mode-pill ${isStoreMode ? 'active' : ''}`}
                        title={isStoreMode ? 'Exit Store Mode' : 'Enter one-handed Store Mode'}
                    >
                        <ShoppingBag size={16} />
                        <span>{isStoreMode ? 'Shopping' : 'Shop'}</span>
                    </button>
                    <button
                        type="button"
                        onClick={() => setShowStoreManager(true)}
                        className="btn-icon"
                        title="Manage Stores"
                    >
                        <Store size={19} />
                    </button>
                    <button
                        type="button"
                        onClick={forceRefresh}
                        className="btn-icon"
                        title="Refresh list"
                    >
                        <RefreshCcw size={19} />
                    </button>
                    <button
                        type="button"
                        onClick={handleLogout}
                        className="btn-icon"
                        title="Logout"
                    >
                        <LogOut size={19} />
                    </button>
                </div>
            </header>

            <StoreManager
                show={showStoreManager}
                onClose={() => setShowStoreManager(false)}
                stores={stores}
                onAddStore={handleAddStore}
                onUpdateStore={handleUpdateStore}
                onDeleteStore={deleteStore}
            />

            {isStoreMode && (
                <div className="store-mode-banner">
                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                        <ShoppingBag size={15} />
                        <span><strong>Store Mode:</strong> Tap any row to check off</span>
                    </div>
                    <button
                        type="button"
                        className="store-mode-quickadd-btn"
                        onClick={() => setShowQuickAddInStoreMode(prev => !prev)}
                    >
                        <Plus size={14} />
                        <span>{showQuickAddInStoreMode ? 'Hide' : 'Quick Add'}</span>
                    </button>
                </div>
            )}

            {(!isStoreMode || showQuickAddInStoreMode) && (
                <AddForm
                    inputRef={inputRef}
                    inputValue={inputValue}
                    setInputValue={setInputValue}
                    quantity={inputQuantity}
                    setQuantity={setInputQuantity}
                    stores={stores}
                    effectiveStoreId={effectiveStoreId}
                    isStoreAutoMatched={isStoreAutoMatched}
                    isFilterLockedStore={isFilterLockedStore}
                    onSelectStoreChip={handleSelectStoreChip}
                    quickSuggestions={quickSuggestions}
                    onQuickAddSuggestion={handleQuickAddSuggestion}
                    onDismissSuggestion={handleDismissSuggestion}
                    uploading={uploading}
                    onAddItem={addItem}
                    fileInputRef={fileInputRef}
                    onImageUpload={handleImageUpload}
                    onVoiceInput={handleVoiceInput}
                    isListening={isListening}
                    onShowScanner={() => setShowScanner(true)}
                    aiEnabled={isAiEnabled}
                />
            )}

            {loading ? (
                <p style={{ textAlign: 'center', opacity: 0.7 }}>Loading...</p>
            ) : (
                <>
                    {/* Full-name Store Filter Pills with active counts */}
                    {(stores.length > 0) && (
                        <nav className="store-filter-bar hide-scrollbar" aria-label="Filter by store">
                            <button
                                type="button"
                                onClick={() => handleSelectFilter('All')}
                                className={`filter-pill ${activeFilter === 'All' ? 'active' : ''}`}
                            >
                                <span>All</span>
                                {storeCounts.all > 0 && <span className="pill-count">{storeCounts.all}</span>}
                            </button>

                            {hasGeneralItems && (
                                <button
                                    type="button"
                                    onClick={() => handleSelectFilter('none')}
                                    className={`filter-pill ${activeFilter === 'none' ? 'active' : ''}`}
                                >
                                    <span>General</span>
                                    {storeCounts.none > 0 && <span className="pill-count">{storeCounts.none}</span>}
                                </button>
                            )}

                            {stores.map(store => {
                                const isActive = activeFilter === store.id.toString()
                                const count = storeCounts[store.id] || 0
                                return (
                                    <button
                                        key={store.id}
                                        type="button"
                                        onClick={() => handleSelectFilter(store.id.toString())}
                                        className={`filter-pill ${isActive ? 'active' : ''}`}
                                        style={{
                                            borderColor: isActive ? store.color : 'rgba(255,255,255,0.22)',
                                            background: isActive ? `${store.color}30` : 'transparent'
                                        }}
                                    >
                                        <span className="chip-dot" style={{ background: store.color }} />
                                        <span>{store.name}</span>
                                        {count > 0 && <span className="pill-count">{count}</span>}
                                    </button>
                                )
                            })}

                            {!isStoreMode && (
                                <button
                                    type="button"
                                    onClick={() => setShowStoreManager(true)}
                                    className="filter-pill add-store-pill"
                                    title="Add or edit stores"
                                >
                                    <Plus size={14} />
                                    <span>Store</span>
                                </button>
                            )}
                        </nav>
                    )}

                    <ul className="list">
                        {groupedItems.length === 0 ? (
                            <div className="empty-state">
                                <Sparkles size={22} style={{ opacity: 0.45 }} />
                                <p>
                                    {activeFilter === 'All'
                                        ? 'Your list is clear. Type an item or tap a staple above!'
                                        : 'Nothing needed at this store right now.'}
                                </p>
                            </div>
                        ) : (
                            groupedItems.map(group => (
                                <div key={group.id} style={{ marginBottom: isStoreMode ? '12px' : '8px' }}>
                                    <div className="store-group-header" style={{ color: group.color }}>
                                        <span>{group.name}</span>
                                    </div>
                                    <div style={{ display: 'flex', flexDirection: 'column', gap: isStoreMode ? '8px' : '5px' }}>
                                        {group.items.map(item => (
                                            <ItemCard
                                                key={item.id}
                                                item={item}
                                                isStoreMode={isStoreMode}
                                                isEditing={editingId === item.id}
                                                editText={editText}
                                                setEditText={setEditText}
                                                editQuantity={editQuantity}
                                                setEditQuantity={setEditQuantity}
                                                stores={stores}
                                                onSaveEdit={saveEdit}
                                                onCancelEdit={cancelEdit}
                                                onToggle={toggleComplete}
                                                onChangeQuantity={changeItemQuantity}
                                                onQuickChangeStore={quickChangeItemStore}
                                                onDelete={deleteItem}
                                                onStartEdit={startEdit}
                                                color={group.color}
                                            />
                                        ))}
                                    </div>
                                </div>
                            ))
                        )}
                    </ul>

                    {completedCount > 0 && (
                        <button type="button" onClick={clearCompleted} className="btn-clear-completed">
                            Clear Completed ({completedCount})
                        </button>
                    )}
                </>
            )}

            {undoState && (
                <div className="undo-toast" role="status">
                    <span>{undoState.label}</span>
                    <button type="button" onClick={handleUndo} className="undo-btn">
                        <RotateCcw size={14} />
                        <span>Undo</span>
                    </button>
                </div>
            )}

            {showScanner && (
                <BarcodeScanner
                    onScan={handleBarcodeDetected}
                    onClose={() => setShowScanner(false)}
                />
            )}
        </div>
    )
}

export default App
