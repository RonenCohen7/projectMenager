import { dal } from "./dal";


async function columnType(table: string, column: string): Promise<string | null> {
    const rows = await dal.execute(
        `SELECT COLUMN_TYPE AS type FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?`,
        [table, column]
    ) as { type: string }[];
    return rows[0]?.type ?? null;
}


//Additive upgrade for existing databases. Names and definitions are constants from code only.
export async function addColumnIfMissing(table: string, column: string, definition: string): Promise<void> {
    if (await columnType(table, column)) return;
    await dal.execute(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
    console.log(`DB upgraded: ${table}.${column}`);
}


//Appends a value at the end of an existing ENUM, keeping every current value in place
export async function addEnumValueIfMissing(table: string, column: string, value: string, nullable: boolean): Promise<void> {
    const type = await columnType(table, column);
    if (!type || !type.toLowerCase().startsWith("enum(") || type.includes(`'${value}'`)) return;
    const extended = `${type.slice(0, -1)},'${value}')`;
    await dal.execute(`ALTER TABLE ${table} MODIFY COLUMN ${column} ${extended} ${nullable ? "NULL" : "NOT NULL"}`);
    console.log(`DB upgraded: ${table}.${column} + ${value}`);
}
