import csv
import json
import os

def main():
    # 1. Load micro_map_data.js to get bounds and dong mappings for each grid ID
    js_path = 'outputs/micro_map_data.js'
    if not os.path.exists(js_path):
        print(f"Error: {js_path} not found.")
        return

    with open(js_path, 'r', encoding='utf-8') as f:
        text = f.read()

    start = text.find('{')
    end = text.rfind('}')
    js_data = json.loads(text[start:end+1])

    grid_mappings = {}
    for cell in js_data['gridCells']:
        grid_mappings[int(cell['id'])] = {
            'dong': cell.get('dong', ''),
            'bounds': cell.get('bounds', [])
        }

    # 2. Read seongdong_grid_final.csv
    csv_path = 'seongdong_grid_final.csv'
    if not os.path.exists(csv_path):
        print(f"Error: {csv_path} not found.")
        return

    grid_records = []
    with open(csv_path, 'r', encoding='cp949') as f:
        reader = csv.DictReader(f)
        for row in reader:
            grid_id = int(row['id'])
            mapping = grid_mappings.get(grid_id, {'dong': '', 'bounds': []})
            
            grid_records.append({
                'id': grid_id,
                'row_index': int(row['row_index']),
                'col_index': int(row['col_index']),
                'store_count': int(float(row['상가수'] or 0)),
                'station_name': row['역명'],
                'station_distance': float(row['역 거리'] or 0),
                'road_distance': float(row['대로변 거리'] or 0),
                'station_score': float(row['역 점수'] or 0),
                'road_score': float(row['대로변 점수'] or 0),
                'store_density_score': float(row['상가밀도점수'] or 0),
                'popup_score': float(row['팝업 점수'] or 0),
                'final_score': float(row['최종지수'] or 0),
                'dong': mapping['dong'],
                'bounds': mapping['bounds']
            })

    # 3. Write out to dashboard/dashboard_grid_data.js
    out_dir = 'dashboard'
    os.makedirs(out_dir, exist_ok=True)
    out_path = os.path.join(out_dir, 'dashboard_grid_data.js')
    
    with open(out_path, 'w', encoding='utf-8') as f:
        f.write("window.SEONGDONG_GRID_DATA = ")
        json.dump(grid_records, f, ensure_ascii=False, indent=2)
        f.write(";\n")

    print(f"Successfully generated {out_path} with {len(grid_records)} records.")

if __name__ == '__main__':
    main()
