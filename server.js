const express = require('express');
const cors = require('cors');
const app = express();
const PORT = process.env.PORT || 3000;

// Middleware
app.use(cors());
app.use(express.json());

// ==================== DATABASE (In-Memory) ====================
let users = {};
let attacks = [];
let commands = {};

// ==================== HELPERS ====================
function generateId() {
    return Date.now().toString(36) + Math.random().toString(36).substr(2, 5);
}

// ==================== API ENDPOINTS ====================

// 1. Register user
app.post('/api/register', (req, res) => {
    const { userId, name, deviceId } = req.body;
    
    if (!userId || !name) {
        return res.status(400).json({ error: 'Missing userId or name' });
    }
    
    users[userId] = {
        id: userId,
        name: name,
        deviceId: deviceId || userId,
        isFlightMode: false,
        attackDetected: false,
        attackCount: 0,
        registeredAt: Date.now()
    };
    
    console.log(`✅ [UCSR.ANB] User registered: ${name} (${userId})`);
    res.json({ 
        success: true, 
        message: 'User registered successfully',
        user: users[userId] 
    });
});

// 2. Report attack
app.post('/api/report-attack', (req, res) => {
    const { userId, smsCount, duration } = req.body;
    
    if (!userId) {
        return res.status(400).json({ error: 'Missing userId' });
    }
    
    const attack = {
        id: generateId(),
        userId: userId,
        userName: users[userId]?.name || 'Unknown',
        smsCount: smsCount || 0,
        duration: duration || 0,
        timestamp: Date.now(),
        flightModeActivated: true
    };
    
    attacks.push(attack);
    
    if (users[userId]) {
        users[userId].attackDetected = true;
        users[userId].attackCount = (users[userId].attackCount || 0) + 1;
        users[userId].isFlightMode = true;
    }
    
    console.log(`🚨 [UCSR.ANB] Attack detected: ${users[userId]?.name || userId} - ${smsCount} SMS in ${duration}s`);
    
    // Send command to device (activate flight mode for 10 minutes)
    if (!commands[userId]) commands[userId] = [];
    commands[userId].push({
        id: generateId(),
        command: 'ACTIVATE_FLIGHT',
        duration: 10,
        timestamp: Date.now(),
        executed: false
    });
    
    res.json({ 
        success: true, 
        attack: attack,
        message: 'Attack reported and flight mode activated' 
    });
});

// 3. Get all users
app.get('/api/users', (req, res) => {
    res.json({ 
        users: Object.values(users),
        total: Object.keys(users).length
    });
});

// 4. Get all attacks
app.get('/api/attacks', (req, res) => {
    const limit = parseInt(req.query.limit) || 50;
    const recentAttacks = attacks.slice(-limit).reverse();
    
    res.json({ 
        attacks: recentAttacks,
        total: attacks.length
    });
});

// 5. Get pending commands for a device (polling)
app.get('/api/commands/:userId', (req, res) => {
    const { userId } = req.params;
    
    if (!commands[userId]) {
        return res.json({ commands: [] });
    }
    
    const pending = commands[userId].filter(cmd => !cmd.executed);
    pending.forEach(cmd => cmd.executed = true);
    
    res.json({ commands: pending });
});

// 6. Admin: Send command to specific user(s)
app.post('/api/admin/command', (req, res) => {
    const { userId, command, duration, scope } = req.body;
    
    if (!command) {
        return res.status(400).json({ error: 'Command is required' });
    }
    
    let targetUsers = [];
    
    if (scope === 'ALL') {
        targetUsers = Object.keys(users);
    } else if (userId) {
        targetUsers = Array.isArray(userId) ? userId : [userId];
    } else {
        return res.status(400).json({ error: 'No target specified' });
    }
    
    const results = targetUsers
        .filter(id => users[id])
        .map(id => {
            if (!commands[id]) commands[id] = [];
            commands[id].push({
                id: generateId(),
                command: command,
                duration: duration || null,
                timestamp: Date.now(),
                executed: false
            });
            return { 
                userId: id, 
                userName: users[id].name 
            };
        });
    
    console.log(`📨 [UCSR.ANB] Admin command "${command}" sent to ${results.length} users`);
    
    res.json({ 
        success: true, 
        affectedUsers: results.length,
        results: results,
        message: `Command "${command}" sent to ${results.length} users`
    });
});

// 7. Update flight mode status
app.post('/api/update-flight-status', (req, res) => {
    const { userId, isFlightMode } = req.body;
    
    if (!userId || isFlightMode === undefined) {
        return res.status(400).json({ error: 'Missing userId or isFlightMode' });
    }
    
    if (users[userId]) {
        users[userId].isFlightMode = isFlightMode;
        if (!isFlightMode) {
            users[userId].attackDetected = false;
        }
        
        console.log(`✈️ [UCSR.ANB] Flight mode ${isFlightMode ? 'ACTIVATED' : 'DEACTIVATED'} for ${users[userId].name}`);
        
        res.json({ 
            success: true, 
            user: users[userId],
            message: `Flight mode ${isFlightMode ? 'activated' : 'deactivated'}`
        });
    } else {
        res.status(404).json({ error: 'User not found' });
    }
});

// 8. Get statistics
app.get('/api/stats', (req, res) => {
    const totalUsers = Object.keys(users).length;
    const totalAttacks = attacks.length;
    const activeAttacks = Object.values(users).filter(u => u.attackDetected).length;
    const flightModeActive = Object.values(users).filter(u => u.isFlightMode).length;
    
    res.json({
        stats: {
            totalUsers,
            totalAttacks,
            activeAttacks,
            flightModeActive
        }
    });
});

// 9. Health check (for Render)
app.get('/', (req, res) => {
    res.json({
        status: 'online',
        service: 'UCSR.ANB Backend',
        version: '1.0.0',
        uptime: process.uptime(),
        timestamp: Date.now()
    });
});

// 10. Get user by ID
app.get('/api/user/:userId', (req, res) => {
    const { userId } = req.params;
    
    if (!users[userId]) {
        return res.status(404).json({ error: 'User not found' });
    }
    
    res.json({
        user: users[userId],
        pendingCommands: commands[userId]?.filter(cmd => !cmd.executed) || []
    });
});

// ==================== START SERVER ====================
app.listen(PORT, () => {
    console.log(`🚀 [UCSR.ANB] Server is running on port ${PORT}`);
    console.log(`📡 API available at: http://localhost:${PORT}/api`);
    console.log(`🏥 Health check: http://localhost:${PORT}/`);
    console.log(`📊 Total users: ${Object.keys(users).length}`);
    console.log(`🛡️ UCSR.ANB Backend is ready!`);
});