# ⚡ VAL - Local AI Assistant

> A powerful local AI assistant that helps you manage projects, automate workflows, and understand your codebase using natural language commands.

![Status](https://img.shields.io/badge/status-active-success)
![Python](https://img.shields.io/badge/python-3.8+-blue)
![License](https://img.shields.io/badge/license-MIT-green)


## ✨ Features

**Phase 1-2 Complete: Real Code Editor with AI**
- 🎯 **Natural Language Commands** - Execute complex tasks using simple commands
- 📁 **Project Management** - Create, run, and manage multiple projects
- 🔄 **Workflow Automation** - Save and repeat common development workflows
- 🧠 **Adaptive Memory** - Learns your preferences and coding patterns
- 🎯 **Goal Tracking** - Set and track development goals
- 📊 **Real-time Logs** - Monitor system activity and AI decisions
- 💻 **Code Understanding** - AI-powered code explanation (with Ollama)
- 🔒 **100% Local** - All data stays on your machine

**NEW: Professional Code Editor (Steps 1-28 in progress)**
- ✅ **Monaco Editor** - VS Code-quality code editing with syntax highlighting
- ✅ **Real File Operations** - Actually modify files on disk (not simulation)
- ✅ **AI-Powered Editing** - Single-file AI improvements with diff preview
- ✅ **Multi-File Refactoring** - Batch file refactoring with Ollama
- ✅ **Smart File Detection** - AI suggests which files to edit
- ✅ **Complete Undo Support** - Revert any file operation
- ✅ **Project Context Lock** - Prevent accidental cross-project modifications
- ✅ **Path Safety** - Directory traversal protection built-in
- ✅ **Dark Theme** - Consistent dark UI across all views
- ✅ **Real-time Search** - Filter 500+ files instantly
## 🚀 Quick Start

### Prerequisites

- **Python 3.8+**
- **MongoDB** 
- **Ollama** (optional, for AI features)

### Installation

1. **Clone the repository:**
```bash
git clone https://github.com/yourusername/val-assistant.git
cd val-assistant
```

2. **Run the quick start script:**

**Windows:**
```powershell
.\start.bat
```

**macOS/Linux:**
```bash
chmod +x start.sh
./start.sh
```

3. **Open your browser:**
```
http://localhost:5000
```

That's it! 🎉

## 📖 Detailed Setup

See [SETUP.md](SETUP.md) for detailed installation and configuration instructions.

## 🎯 Usage Examples

### Create a React Project
```
Command: Create a React dashboard with TypeScript and Tailwind
```

VAL will:
1. Parse your intent
2. Show planned steps
3. Execute:
   - Create project directory
   - Initialize Vite with React + TypeScript
   - Install dependencies
   - Setup Tailwind CSS
   - Create folder structure

### Run Health Check
```
Command: Check system health
```

### Explain Code
```
Command: Explain the authentication logic in auth.js
```

## 🏗️ Architecture

```
┌─────────────────────────────────────┐
│         Frontend (HTML/JS)          │
│  ┌──────────┐  ┌────────────────┐  │
│  │ Command  │  │  Project/Goal  │  │
│  │ Console  │  │   Management   │  │
│  └──────────┘  └────────────────┘  │
└────────────┬────────────────────────┘
             │ HTTP/REST
┌────────────▼────────────────────────┐
│      Backend (Flask + Python)       │
│  ┌──────────┐  ┌────────────────┐  │
│  │   API    │  │    Command     │  │
│  │ Routes   │  │    Parser      │  │
│  └──────────┘  └────────────────┘  │
└────────────┬────────────────────────┘
             │
┌────────────▼────────────────────────┐
│      MongoDB (Database)             │
│  Projects | Workflows | Memory      │
│  Goals    | Logs      | Sessions    │
└─────────────────────────────────────┘
             │
┌────────────▼────────────────────────┐
│      Ollama (AI - Optional)         │
│  Code Explanation | Chat | Analysis │
└─────────────────────────────────────┘
```

## 🛠️ Tech Stack

**Frontend:**
- Vanilla JavaScript (ES6+)
- HTML5 / CSS3
- Font Awesome Icons

**Backend:**
- Flask 2.3.3
- Flask-CORS
- Flask-PyMongo
- Python 3.8+

**Database:**
- MongoDB 4.5+

**AI (Optional):**
- Ollama
- Models: Mistral, CodeLlama

## 📁 Project Structure

```
val-assistant/
├── backend/
│   ├── app.py              # Flask application
│   ├── init_db.py          # Database initialization
│   ├── requirements.txt    # Python dependencies
│   └── venv/              # Virtual environment
├── frontend/
│   ├── index.html         # Main application
│   ├── css/
│   │   └── style.css      # Styles
│   └── js/
│       ├── api.js         # API client
│       ├── app.js         # Main app logic
│       ├── views.js       # View management
│       └── router.js      # Routing
├── projects/              # User projects (auto-created)
├── SETUP.md              # Detailed setup guide
├── README.md             # This file
└── start.bat             # Quick start script
```

## 🔌 API Documentation

### Health Check
```http
GET /api/health
```

### Projects
```http
GET    /api/projects
POST   /api/projects
DELETE /api/projects/:id
```

### Commands
```http
POST   /api/command/execute
POST   /api/code/explain
```

See [SETUP.md](SETUP.md) for complete API documentation.

## 🎨 Screenshots

### Command Console
Execute natural language commands with real-time feedback.

### Project Management
Manage multiple projects with health monitoring.

### Workflow Automation
Save and repeat common development workflows.

## 🗺️ Roadmap

- [ ] Voice input/output integration
- [ ] Multi-language support
- [ ] VSCode extension
- [ ] Docker deployment
- [ ] Custom AI model training
- [ ] Team collaboration features
- [ ] Cloud sync (optional)

## 🤝 Contributing

Contributions are welcome! Please feel free to submit a Pull Request.

1. Fork the project
2. Create your feature branch (`git checkout -b feature/AmazingFeature`)
3. Commit your changes (`git commit -m 'Add some AmazingFeature'`)
4. Push to the branch (`git push origin feature/AmazingFeature`)
5. Open a Pull Request

## 📄 License

This project is licensed under the MIT License - see the [LICENSE](LICENSE) file for details.

## 🙏 Acknowledgments

- Ollama for local AI capabilities
- MongoDB for flexible data storage
- Flask for the robust backend framework

## 📞 Support

- 📧 Email: support@valassistant.dev
- 💬 Discord: [Join our community](https://discord.gg/valassistant)
- 🐛 Issues: [GitHub Issues](https://github.com/yourusername/val-assistant/issues)

---

**Made with ⚡ by developers, for developers**

