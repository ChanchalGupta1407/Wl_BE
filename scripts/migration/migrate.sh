#!/bin/bash

# This script migrates data from a source MongoDB to a destination MongoDB.

# --- Configuration ---
# Set your source and destination MongoDB connection strings here.
# IMPORTANT: Replace placeholders with your actual connection details.
SOURCE_MONGO_URL="mongodb+srv://solutionsdeotech:GeT7WAZBKds0pBHp@cluster0.ok1d3.mongodb.net/workleisure-mobiledb?retryWrites=true&w=majority&appName=Cluster0"
DESTINATION_MONGO_URL="mongodb+srv://abhimanyu_db_user:kZrT2elrrc509UWE@development.wjidldk.mongodb.net/dev_wl?appName=Development"

# List of models to migrate. Add or remove model names as needed.
# These names should match the model filenames in src/models/
MODELS_TO_MIGRATE=(
    "masterData"
    "plan"
    "activeSubscription"
    "bank-details"
    "entity"
    "tables"
    "booking"
    "conversation"
    "creditpoint"
    "enquirySchema"
    "feedback"
    "invitation"
    "keyhiglights"
    "Menu"
    "message"
    "notification"
    "organisation"
    "paymentMethod"
    "paymentTransaction"
    "promoCodes"
    "referral"
    "reply"
    "supportTicket"
    "transaction"
    "user"
    "walletTransaction"
    "address"
)

# --- Migration Steps ---

# 1. Export data from the source database
echo "--- Starting data export from source database ---"
node ./export.js "$SOURCE_MONGO_URL" "${MODELS_TO_MIGRATE[@]}"
if [ $? -ne 0 ]; then
    echo "Export failed. Aborting migration."
    exit 1
fi
echo "--- Data export completed ---"
echo ""

# 2. Import data into the destination database
echo "--- Starting data import to destination database ---"
node ./import.js "$DESTINATION_MONGO_URL" "${MODELS_TO_MIGRATE[@]}"
if [ $? -ne 0 ]; then
    echo "Import failed."
    exit 1
fi
echo "--- Data import completed ---"
echo ""

echo "Migration script finished."
