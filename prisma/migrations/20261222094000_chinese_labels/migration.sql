-- Chinese labels of the catalogue referential (22 December 2026).
--
-- Additive: adds the 'zh' key to the labels of the launch categories, fields
-- and options already stored, and only where it is missing. The French and
-- English labels do not change. A new database gets the same labels from
-- `installLaunchReferential`.

UPDATE "vehicle_categories" AS target
SET "labels" = target."labels" || jsonb_build_object('zh', source.zh)
FROM (VALUES
  ('car-suv', '轿车和 SUV'),
  ('pickup-van', '皮卡和厢式货车'),
  ('truck', '卡车'),
  ('bus-minibus', '客车和小巴'),
  ('motorcycle', '摩托车'),
  ('machinery', '工程机械')
) AS source(code, zh)
WHERE target."code" = source.code AND NOT jsonb_exists(target."labels", 'zh');

UPDATE "attribute_definitions" AS target
SET "labels" = target."labels" || jsonb_build_object('zh', source.zh)
FROM (VALUES
  ('fuel_type', '能源类型'),
  ('transmission', '变速箱'),
  ('body_type', '车身类型'),
  ('mileage_km', '行驶里程'),
  ('seats', '座位数'),
  ('doors', '车门数'),
  ('payload_kg', '载重量'),
  ('cargo_dimensions', '货厢尺寸'),
  ('cab_type', '驾驶室'),
  ('gross_weight_kg', '最大总质量'),
  ('axles', '车轴数'),
  ('seating_layout', '座位布局'),
  ('equipment', '配置'),
  ('engine_cc', '排量'),
  ('motorcycle_type', '摩托车类型'),
  ('machine_type', '机械类型'),
  ('operating_hours', '工作小时数'),
  ('capacity', '额定能力')
) AS source(code, zh)
WHERE target."code" = source.code AND NOT jsonb_exists(target."labels", 'zh');

UPDATE "attribute_options" AS target
SET "labels" = target."labels" || jsonb_build_object('zh', source.zh)
FROM (VALUES
  ('fuel_type', 'petrol', '汽油'),
  ('fuel_type', 'diesel', '柴油'),
  ('fuel_type', 'hybrid', '混合动力'),
  ('fuel_type', 'electric', '纯电动'),
  ('transmission', 'manual', '手动'),
  ('transmission', 'automatic', '自动'),
  ('body_type', 'sedan', '轿车'),
  ('body_type', 'suv', 'SUV'),
  ('body_type', 'tipper', '自卸'),
  ('body_type', 'flatbed', '平板'),
  ('cab_type', 'single', '单排'),
  ('cab_type', 'double', '双排'),
  ('motorcycle_type', 'road', '公路车'),
  ('motorcycle_type', 'trail', '拉力车'),
  ('motorcycle_type', 'scooter', '踏板车'),
  ('machine_type', 'excavator', '挖掘机'),
  ('machine_type', 'loader', '装载机'),
  ('machine_type', 'forklift', '叉车')
) AS source(attribute_code, code, zh)
JOIN "attribute_definitions" AS definition ON definition."code" = source.attribute_code
WHERE target."attribute_definition_id" = definition."id" AND target."code" = source.code AND NOT jsonb_exists(target."labels", 'zh');
