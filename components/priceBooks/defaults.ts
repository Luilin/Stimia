import { PriceBook } from '../../types';

export const DEFAULT_BOOKS: PriceBook[] = [
    {
        id: 'pb_default',
        name: 'Listino Regionale 2024',
        description: 'Prezzario di esempio: opere edili, architettoniche e impiantistiche',
        rootCategory: {
            id: 'root',
            code: '',
            name: 'Root',
            items: [],
            children: [
                {
                    id: 'cat_1',
                    code: 'A',
                    name: 'Scavi e Demolizioni',
                    color: '#e0f2fe',
                    items: [],
                    children: [
                        {
                            id: 'sub_1_1',
                            code: 'A.01',
                            name: 'Scavi in genere',
                            children: [],
                            items: [
                                { id: 'item_1', code: 'A.01.01', description: 'Scavo a sezione obbligata', uom: 'm³', price: 12.50 },
                                { id: 'item_2', code: 'A.01.02', description: 'Scavo di sbancamento', uom: 'm³', price: 8.40 },
                            ]
                        },
                        {
                            id: 'sub_1_2',
                            code: 'A.02',
                            name: 'Demolizioni',
                            children: [],
                            items: [
                                { id: 'item_3', code: 'A.02.01', description: 'Demolizione CLS armato', uom: 'm³', price: 150.00 },
                            ]
                        }
                    ]
                },
                {
                    id: 'cat_2',
                    code: 'B',
                    name: 'Opere Strutturali',
                    color: '#fce7f3',
                    items: [],
                    children: [
                        {
                            id: 'sub_2_1',
                            code: 'B.01',
                            name: 'Calcestruzzi',
                            children: [],
                            items: [
                                { id: 'item_4', code: 'B.01.01', description: 'CLS Rck 30', uom: 'm³', price: 120.00 },
                            ]
                        }
                    ]
                },
                {
                    id: 'cat_3',
                    code: 'C',
                    name: 'Opere Architettoniche',
                    color: '#dcfce7',
                    items: [],
                    children: [
                        {
                            id: 'sub_3_1',
                            code: 'C.01',
                            name: 'Murature e Tramezzi',
                            children: [],
                            items: [
                                { id: 'item_5', code: 'C.01.01', description: 'Tramezzo in laterizio 8 cm', uom: 'm²', price: 28.50 },
                                { id: 'item_6', code: 'C.01.02', description: 'Muratura in blocchi di tufo 30 cm', uom: 'm³', price: 145.00 },
                                { id: 'item_7', code: 'C.01.03', description: 'Parete in cartongesso doppia lastra', uom: 'm²', price: 42.00 },
                            ]
                        },
                        {
                            id: 'sub_3_2',
                            code: 'C.02',
                            name: 'Intonaci e Finiture',
                            children: [],
                            items: [
                                { id: 'item_8', code: 'C.02.01', description: 'Intonaco civile interno', uom: 'm²', price: 14.50 },
                                { id: 'item_9', code: 'C.02.02', description: 'Rasatura e pittura lavabile (due mani)', uom: 'm²', price: 9.80 },
                                { id: 'item_10', code: 'C.02.03', description: 'Controsoffitto in cartongesso', uom: 'm²', price: 35.00 },
                            ]
                        },
                        {
                            id: 'sub_3_3',
                            code: 'C.03',
                            name: 'Pavimenti e Rivestimenti',
                            children: [],
                            items: [
                                { id: 'item_11', code: 'C.03.01', description: 'Massetto cementizio per sottofondo', uom: 'm²', price: 12.00 },
                                { id: 'item_12', code: 'C.03.02', description: 'Pavimento in gres porcellanato 60x60', uom: 'm²', price: 45.00 },
                                { id: 'item_13', code: 'C.03.03', description: 'Battiscopa in ceramica h 10 cm', uom: 'm', price: 8.50 },
                            ]
                        },
                        {
                            id: 'sub_3_4',
                            code: 'C.04',
                            name: 'Serramenti e Porte',
                            children: [],
                            items: [
                                { id: 'item_14', code: 'C.04.01', description: 'Porta interna in legno tamburato', uom: 'cad', price: 220.00 },
                                { id: 'item_15', code: 'C.04.02', description: 'Finestra in PVC con doppio vetro', uom: 'm²', price: 180.00 },
                                { id: 'item_16', code: 'C.04.03', description: "Portoncino d'ingresso blindato", uom: 'cad', price: 950.00 },
                            ]
                        }
                    ]
                },
                {
                    id: 'cat_4',
                    code: 'D',
                    name: 'Impianti',
                    color: '#e0e7ff',
                    items: [],
                    children: [
                        {
                            id: 'sub_4_1',
                            code: 'D.01',
                            name: 'Impianto Elettrico',
                            children: [],
                            items: [
                                { id: 'item_17', code: 'D.01.01', description: 'Punto luce completo (frutto e placche)', uom: 'cad', price: 45.00 },
                                { id: 'item_18', code: 'D.01.02', description: 'Punto presa 16A con terra', uom: 'cad', price: 38.00 },
                                { id: 'item_19', code: 'D.01.03', description: 'Quadro elettrico 12 moduli', uom: 'cad', price: 180.00 },
                                { id: 'item_20', code: 'D.01.04', description: 'Cavo elettrico 3x2,5 mm²', uom: 'm', price: 3.20 },
                            ]
                        },
                        {
                            id: 'sub_4_2',
                            code: 'D.02',
                            name: 'Impianto Idraulico',
                            children: [],
                            items: [
                                { id: 'item_21', code: 'D.02.01', description: 'Punto acqua fredda/calda', uom: 'cad', price: 55.00 },
                                { id: 'item_22', code: 'D.02.02', description: 'Scarico in PVC diametro 50 mm', uom: 'm', price: 12.00 },
                                { id: 'item_23', code: 'D.02.03', description: 'Termoarredo in acciaio', uom: 'cad', price: 320.00 },
                            ]
                        },
                        {
                            id: 'sub_4_3',
                            code: 'D.03',
                            name: 'Climatizzazione',
                            children: [],
                            items: [
                                { id: 'item_24', code: 'D.03.01', description: 'Split climatizzatore 9000 BTU', uom: 'cad', price: 650.00 },
                                { id: 'item_25', code: 'D.03.02', description: 'Linea frigorifera completa', uom: 'm', price: 18.00 },
                            ]
                        },
                        {
                            id: 'sub_4_4',
                            code: 'D.04',
                            name: 'Sicurezza e Antincendio',
                            children: [],
                            items: [
                                { id: 'item_26', code: 'D.04.01', description: 'Rilevatore di fumo', uom: 'cad', price: 35.00 },
                                { id: 'item_27', code: 'D.04.02', description: 'Estintore a polvere 6 kg', uom: 'cad', price: 55.00 },
                                { id: 'item_28', code: 'D.04.03', description: 'Citofono con videocamera', uom: 'cad', price: 280.00 },
                            ]
                        }
                    ]
                }
            ]
        }
    }
];
