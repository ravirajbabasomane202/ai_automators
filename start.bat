@echo off
echo ========================================
echo   VAL Assistant - Quick Start Script
echo ========================================
echo.

REM Check if MongoDB is running
echo [1/5] Checking MongoDB...
mongod --version >nul 2>&1
if %errorlevel% neq 0 (
    echo [ERROR] MongoDB is not installed!
    echo Please install MongoDB from: https://www.mongodb.com/try/download/community
    pause
    exit /b 1
)
echo [OK] MongoDB found

REM Check if Python is installed
echo [2/5] Checking Python...
python --version >nul 2>&1
if %errorlevel% neq 0 (
    echo [ERROR] Python is not installed!
    echo Please install Python 3.8+ from: https://www.python.org/downloads/
    pause
    exit /b 1
)
echo [OK] Python found

@REM REM Check if virtual environment exists
@REM echo [3/5] Checking virtual environment...
@REM if not exist "backend\venv\" (
@REM     echo Creating virtual environment...
@REM     cd backend
@REM     python -m venv venv
@REM     cd ..
@REM     echo [OK] Virtual environment created
@REM ) else (
@REM     echo [OK] Virtual environment exists
@REM )

@REM REM Install dependencies
@REM echo [4/5] Installing dependencies...
@REM cd backend
@REM call venv\Scripts\activate
@REM pip install -q -r requirements.txt
@REM if %errorlevel% neq 0 (
@REM     echo [ERROR] Failed to install dependencies
@REM     pause
@REM     exit /b 1
@REM )
@REM echo [OK] Dependencies installed

REM Initialize database
echo [5/5] Initializing database...
python init_db.py
if %errorlevel% neq 0 (
    echo [WARNING] Database initialization failed. You may need to start MongoDB first.
    echo.
    echo To start MongoDB manually, run:
    echo   mongod --dbpath "D:\mongodb\data"
    echo.
    echo Then run this script again.
    pause
    exit /b 1
)

echo.
echo ========================================
echo   Setup Complete! Starting Server...
echo ========================================
echo.
echo   Backend API: http://localhost:5000/api
echo   Frontend:    http://localhost:5000
echo.
echo   Press Ctrl+C to stop the server
echo.

python app.py
