import os
import glob

replacements = [
    # User-facing text
    ("Dataset Practice", "Skill Drills"),
    ("dataset practice", "skill drills"),
    ("Dataset practice", "Skill drills"),
    
    # URL variables/routes
    ("dataset_practice", "skill_drills"),
    ("dataset-practice", "skill-drills"),
]

files_to_check = glob.glob("templates/**/*.html", recursive=True)
files_to_check += ["server.ts", "README.md", "public/css/style.css"]

for filepath in files_to_check:
    if os.path.isfile(filepath):
        with open(filepath, "r", encoding="utf-8") as f:
            content = f.read()
        
        new_content = content
        for old, new in replacements:
            new_content = new_content.replace(old, new)
            
        if new_content != content:
            with open(filepath, "w", encoding="utf-8") as f:
                f.write(new_content)
            print(f"Updated {filepath}")
