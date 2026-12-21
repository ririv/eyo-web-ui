"""Generate synthetic binary fixtures for file-preview tests and Mock."""

from pathlib import Path

from docx import Document
from openpyxl import Workbook
from pptx import Presentation
from pptx.dml.color import RGBColor
from pptx.util import Inches, Pt
from reportlab.pdfgen import canvas

output = Path(__file__).resolve().parents[1] / 'packages/app-ui/src/lib/bridge/mock/assets'

pdf = canvas.Canvas(str(output / 'preview.pdf'), pagesize=(420, 297), invariant=True)
pdf.setTitle('PDF Preview Sample')
for page in ('PDF Preview Sample', 'Second PDF Page'):
    pdf.setFont('Helvetica-Bold', 24)
    pdf.drawString(32, 232, page)
    pdf.setFont('Helvetica', 13)
    pdf.drawString(32, 198, 'Local file preview from chat and the file browser.')
    pdf.showPage()
pdf.save()

word = Document()
word.add_heading('Word Preview Sample', 0)
word.add_paragraph('项目报告 · 用来验证标题、正文和表格。')
table = word.add_table(rows=1, cols=2)
table.style = 'Table Grid'
for left, right in [('项目', '数量'), ('文件预览', '4')]:
    cells = table.rows[0].cells if left == '项目' else table.add_row().cells
    cells[0].text, cells[1].text = left, right
word.save(output / 'preview.docx')

workbook = Workbook()
summary = workbook.active
summary.title = '汇总'
summary.append(['格式', '数量', '可预览'])
summary.append(['PDF', 2, True])
summary.append(['Office', 3, True])
details = workbook.create_sheet('明细')
details.append(['文件', '状态'])
details.append(['preview.pptx', '已就绪'])
workbook.save(output / 'preview.xlsx')

deck = Presentation()
deck.slide_width, deck.slide_height = Inches(10), Inches(5.625)
for heading, text in [('PowerPoint Preview Sample', '本地预览 · 可逐页查看'), ('Second Slide', '这是第二页。')]:
    slide = deck.slides.add_slide(deck.slide_layouts[6])
    fill = slide.background.fill
    fill.solid()
    fill.fore_color.rgb = RGBColor.from_string('E7EEFF')
    body = slide.shapes.add_textbox(Inches(0.65), Inches(1.55), Inches(8.7), Inches(2))
    body.text_frame.text = heading
    body.text_frame.paragraphs[0].font.size = Pt(32)
    body.text_frame.add_paragraph().text = text
deck.save(output / 'preview.pptx')
