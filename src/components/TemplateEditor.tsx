"use client";

import { useState, useRef } from "react";
import styles from "./TemplateEditor.module.css";

// ... (인터페이스 및 다른 함수들은 이전과 동일)
interface TemplateEditorProps {
  content: string;
  onChange: (content: string) => void;
  placeholder?: string;
}

export default function TemplateEditor({ content, onChange, placeholder = "템플릿 내용을 입력하세요..." }: TemplateEditorProps) {
  const [isFocused, setIsFocused] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  // === 🌟 [추가됨] 커스텀 테이블 상태 ===
  const [tableRows, setTableRows] = useState(3);
  const [tableCols, setTableCols] = useState(3);

  // ... (insertVariable, extractVariables 함수는 이전과 동일)
  const insertVariable = (variable: string) => {
    const textarea = textareaRef.current;
    if (!textarea) return;

    const start = textarea.selectionStart;
    const end = textarea.selectionEnd;
    const variableText = `{{${variable}}}`;
    
    const newContent = content.substring(0, start) + variableText + content.substring(end);
    onChange(newContent);
    
    setTimeout(() => {
      const newCursorPos = start + variableText.length;
      textarea.setSelectionRange(newCursorPos, newCursorPos);
      textarea.focus();
    }, 0);
  };

  const extractVariables = (text: string): string[] => {
    const regex = /\{\{([^}]+)\}\}/g;
    const variables: string[] = [];
    let match;
    
    while ((match = regex.exec(text)) !== null) {
      if (!variables.includes(match[1])) {
        variables.push(match[1]);
      }
    }
    
    return variables;
  };

  const variables = extractVariables(content);

  // === 🌟 [추가됨] 커스텀 테이블 생성 함수 ===
  const insertCustomTable = () => {
    const textarea = textareaRef.current;
    if (!textarea) return;

    if (tableRows < 1 || tableCols < 1) {
      alert("행과 열의 개수는 1 이상이어야 합니다.");
      return;
    }

    const tableHTML = `<table class="${styles.unifiedTable}"><thead><tr><th colspan="2">사용자 (갑)</th><th colspan="2">근로자 (을)</th></tr></thead><tbody><tr><td>회사명</td><td colspan="2">{{company_name}}</td><td>주 소</td><td colspan="2">{{party_address}}</td></tr><tr><td rowspan="2">주 소</td><td rowspan="2" colspan="2">{{company_address}}</td><td>생년월일</td><td colspan="2">{{birth_date}}</td></tr><tr><td>대표이사</td><td>{{ceo_name}}</td><td>(서명/인)</td><td>성 명</td><td colspan="2"></td></tr></tbody></table><div style="margin-top: 20px;"><span style="margin-right: 20px;">대표이사</span><span style="margin-right: 20px;">{{ceo_name}}</span><span style="margin-right: 20px;">(서명/인)</span><span style="margin-right: 20px;">성 명</span><span>{{worker_name}}</span></div>`;

    const cursorPos = textarea.selectionStart;
    const newContent = content.substring(0, cursorPos) + tableHTML + content.substring(cursorPos);
    onChange(newContent);

    setTimeout(() => {
      textarea.focus();
      textarea.setSelectionRange(cursorPos + tableHTML.length, cursorPos + tableHTML.length);
    }, 0);
  };

  return (
    <div className={styles.editorContainer}>
      {/* 툴바 */}
      <div className={styles.toolbar}>
        <div className={styles.toolbarSection}>
          <span className={styles.toolbarLabel}>변수 삽입:</span>
          <div className={styles.variableButtons}>
            <button
              type="button"
              className={styles.variableBtn}
              onClick={() => insertVariable("party_name")}
              title="계약자 이름"
            >
              {`{{party_name}}`}
            </button>
            <button
              type="button"
              className={styles.variableBtn}
              onClick={() => insertVariable("company_name")}
              title="회사명"
            >
              {`{{company_name}}`}
            </button>
            <button
              type="button"
              className={styles.variableBtn}
              onClick={() => insertVariable("contract_date")}
              title="계약일자 (전체)"
            >
              {`{{contract_date}}`}
            </button>
            <button
              type="button"
              className={styles.variableBtn}
              onClick={() => insertVariable("contract_year")}
              title="계약년도"
            >
              {`{{contract_year}}`}
            </button>
            <button
              type="button"
              className={styles.variableBtn}
              onClick={() => insertVariable("contract_month")}
              title="계약월"
            >
              {`{{contract_month}}`}
            </button>
            <button
              type="button"
              className={styles.variableBtn}
              onClick={() => insertVariable("contract_day")}
              title="계약일"
            >
              {`{{contract_day}}`}
            </button>
            <button
              type="button"
              className={styles.variableBtn}
              onClick={() => insertVariable("overtime_hours")}
              title="월 근무시간"
            >
              {`{{overtime_hours}}`}
            </button>
            <button
              type="button"
              className={styles.variableBtn}
              onClick={() => insertVariable("workplace")}
              title="근무지"
            >
              {`{{workplace}}`}
            </button>
            <button
              type="button"
              className={styles.variableBtn}
              onClick={() => insertVariable("salary")}
              title="급여"
            >
              {`{{salary}}`}
            </button>
            <button
              type="button"
              className={styles.variableBtn}
              onClick={() => insertVariable("start_date")}
              title="시작일"
            >
              {`{{start_date}}`}
            </button>
            <button
              type="button"
              className={styles.variableBtn}
              onClick={() => insertVariable("end_date")}
              title="종료일"
            >
              {`{{end_date}}`}
            </button>
            <button
              type="button"
              className={styles.variableBtn}
              onClick={() => insertVariable("year")}
              title="년도"
            >
              {`{{year}}`}
            </button>
            <button
              type="button"
              className={styles.variableBtn}
              onClick={() => insertVariable("month")}
              title="월"
            >
              {`{{month}}`}
            </button>
            <button
              type="button"
              className={styles.variableBtn}
              onClick={() => insertVariable("day")}
              title="일"
            >
              {`{{day}}`}
            </button>
            <button
              type="button"
              className={styles.variableBtn}
              onClick={() => insertVariable("overtime_hours")}
              title="고정OT(연장/야간) 시간"
            >
              {`{{overtime_hours}}`}
            </button>
            <button
              type="button"
              className={styles.variableBtn}
              onClick={() => insertVariable("holiday_overtime_hours")}
              title="고정OT(휴일) 시간"
            >
              {`{{holiday_overtime_hours}}`}
            </button>
            <button
              type="button"
              className={styles.variableBtn}
              onClick={() => insertVariable("over_time")}
              title="초과근무"
            >
              {`{{over_time}}`}
            </button>
            <button
              type="button"
              className={styles.variableBtn}
              onClick={() => insertVariable("meal_allowance")}
              title="식대"
            >
              {`{{meal_allowance}}`}
            </button>
            <button
              type="button"
              className={styles.variableBtn}
              onClick={() => insertVariable("position_allowance")}
              title="직책수당"
            >
              {`{{position_allowance}}`}
            </button>
            <button
              type="button"
              className={styles.variableBtn}
              onClick={() => insertVariable("total__salary")}
              title="총 급여"
            >
              {`{{total__salary}}`}
            </button>
            <button
              type="button"
              className={styles.variableBtn}
              onClick={() => insertVariable("company_address")}
              title="회사 주소"
            >
              {`{{company_address}}`}
            </button>
            <button
              type="button"
              className={styles.variableBtn}
              onClick={() => insertVariable("worker_name")}
              title="근로자 성명"
            >
              {`{{worker_name}}`}
            </button>
            <button
              type="button"
              className={styles.variableBtn}
              onClick={() => insertVariable("worker_birth")}
              title="근로자 생년월일"
            >
              {`{{worker_birth}}`}
            </button>
            <button
              type="button"
              className={styles.variableBtn}
              onClick={() => insertVariable("party_address")}
              title="근로자 주소"
            >
              {`{{party_address}}`}
            </button>
            <button
              type="button"
              className={styles.variableBtn}
              onClick={() => insertVariable("birth_date")}
              title="생년월일"
            >
              {`{{birth_date}}`}
            </button>
            <button
              type="button"
              className={styles.variableBtn}
              onClick={() => insertVariable("ceo_name")}
              title="대표이사 성명"
            >
              {`{{ceo_name}}`}
            </button>
            <button
              type="button"
              className={styles.variableBtn}
              onClick={() => insertVariable("signature")}
              title="서명"
            >
              {`{{signature}}`}
            </button>
            <button
              type="button"
              className={styles.variableBtn}
              onClick={() => insertVariable("worker_signature")}
              title="근로자 서명"
            >
              {`{{worker_signature}}`}
            </button>
            <button
              type="button"
              className={styles.variableBtn}
              onClick={() => insertVariable("company_signature")}
              title="회사 서명"
            >
              {`{{company_signature}}`}
            </button>
          </div>
        </div>
        
        <div className={styles.toolbarSection}>
          <span className={styles.toolbarLabel}>기본 서식:</span>
          <div className={styles.formatButtons}>
            <button
              type="button"
              className={styles.formatBtn}
              onClick={() => {
                const textarea = textareaRef.current;
                if (!textarea) return;
                
                const start = textarea.selectionStart;
                const end = textarea.selectionEnd;
                const selectedText = content.substring(start, end);
                
                if (selectedText) {
                  const newContent = content.substring(0, start) + 
                    `**${selectedText}**` + 
                    content.substring(end);
                  onChange(newContent);
                }
              }}
              title="굵게"
            >
              <strong>B</strong>
            </button>
            <button
              type="button"
              className={styles.formatBtn}
              onClick={() => {
                const textarea = textareaRef.current;
                if (!textarea) return;
                
                const start = textarea.selectionStart;
                const end = textarea.selectionEnd;
                const selectedText = content.substring(start, end);
                
                if (selectedText) {
                  const newContent = content.substring(0, start) + 
                    `*${selectedText}*` + 
                    content.substring(end);
                  onChange(newContent);
                }
              }}
              title="기울임"
            >
              <em>I</em>
            </button>
            <button
              type="button"
              className={styles.formatBtn}
              onClick={() => {
                const textarea = textareaRef.current;
                if (!textarea) return;
                
                const start = textarea.selectionStart;
                const end = textarea.selectionEnd;
                const selectedText = content.substring(start, end);
                
                if (selectedText) {
                  const newContent = content.substring(0, start) + 
                    `\`${selectedText}\`` + 
                    content.substring(end);
                  onChange(newContent);
                }
              }}
              title="코드"
            >
              <code>C</code>
            </button>
            <button
              type="button"
              className={styles.formatBtn}
              onClick={() => {
                const textarea = textareaRef.current;
                if (!textarea) return;
                
                const start = textarea.selectionStart;
                const end = textarea.selectionEnd;
                const selectedText = content.substring(start, end);
                
                if (selectedText) {
                  const newContent = content.substring(0, start) + 
                    `<center>${selectedText}</center>` + 
                    content.substring(end);
                  onChange(newContent);
                }
              }}
              title="가운데 정렬"
            >
              <span>⨀</span>
            </button>
          </div>
        </div>
        
        {/* === 🌟 [추가됨] 커스텀 테이블 생성 UI === */}
        <div className={styles.toolbarSection}>
          <span className={styles.toolbarLabel}>커스텀 테이블:</span>
          <div className={styles.customTableCreator}>
            <label>행:</label>
            <input
              type="number"
              min="1"
              value={tableRows}
              onChange={(e) => setTableRows(parseInt(e.target.value, 10))}
              className={styles.tableInput}
            />
            <label>열:</label>
            <input
              type="number"
              min="1"
              value={tableCols}
              onChange={(e) => setTableCols(parseInt(e.target.value, 10))}
              className={styles.tableInput}
            />
            <button type="button" onClick={insertCustomTable} className={styles.createTableBtn}>
              생성
            </button>
          </div>
        </div>
        
        <div className={styles.toolbarSection}>
          <span className={styles.toolbarLabel}>구조:</span>
          <div className={styles.formatButtons}>
            <button
              type="button"
              className={styles.formatBtn}
              onClick={() => {
                const textarea = textareaRef.current;
                if (!textarea) return;
                
                const cursorPos = textarea.selectionStart;
                
                // === 🌟 [수정됨] 이미지와 동일한 HTML 테이블 구조 ===
                const tableTemplate = `
<table class="${styles.salaryTable}">
  <thead>
    <tr>
      <th>구분</th>
      <th>기본급</th>
      <th>고정OT(연장/야간/휴일)</th>
      <th>식대</th>
      <th>직책수당</th>
      <th>합계</th>
    </tr>
  </thead>
  <tbody>
    <tr>
      <td>월</td>
      <td>{{base_salary}}</td>
      <td>월 {{overtime_hours}} 시간</td>
      <td>{{meal_allowance}}</td>
      <td>{{position_allowance}}</td>
      <td>{{total_salary}}</td>
    </tr>
  </tbody>
</table>
`;
                
                const newContent = content.substring(0, cursorPos) + 
                  tableTemplate + 
                  content.substring(cursorPos);
                onChange(newContent);
                
                setTimeout(() => {
                  textarea.focus();
                  textarea.setSelectionRange(cursorPos + tableTemplate.length, cursorPos + tableTemplate.length);
                }, 0);
              }}
              title="급여 테이블 삽입"
            >
              <span>⊞</span>
            </button>
            <button
              type="button"
              className={styles.formatBtn}
              onClick={() => {
                const textarea = textareaRef.current;
                if (!textarea) return;
                
                const start = textarea.selectionStart;
                const end = textarea.selectionEnd;
                const cursorPos = start;
                
                const lineBreak = '\n---\n';
                
                const newContent = content.substring(0, cursorPos) + 
                  lineBreak + 
                  content.substring(cursorPos);
                onChange(newContent);
                
                // 커서를 구분선 다음으로 이동
                setTimeout(() => {
                  const newCursorPos = cursorPos + lineBreak.length;
                  textarea.setSelectionRange(newCursorPos, newCursorPos);
                  textarea.focus();
                }, 0);
              }}
              title="구분선"
            >
              <span>—</span>
            </button>
            <button
              type="button"
              className={styles.formatBtn}
              onClick={() => {
                const textarea = textareaRef.current;
                if (!textarea) return;
                
                const start = textarea.selectionStart;
                const end = textarea.selectionEnd;
                const cursorPos = start;
                
                const signatureWrapper = '\n<div class="signature__wrapper">{{party_name}} {{company_signature}}</div>\n';
                
                const newContent = content.substring(0, cursorPos) + 
                  signatureWrapper + 
                  content.substring(cursorPos);
                onChange(newContent);
                
                // 커서를 서명 래퍼 다음으로 이동
                setTimeout(() => {
                  const newCursorPos = cursorPos + signatureWrapper.length;
                  textarea.setSelectionRange(newCursorPos, newCursorPos);
                  textarea.focus();
                }, 0);
              }}
              title="서명 래퍼"
            >
              <span>✍️</span>
            </button>
          </div>
        </div>
      </div>

      {/* 에디터 (이전과 동일) */}
      <div className={`${styles.editor} ${isFocused ? styles.focused : ""}`}>
        <textarea
          ref={textareaRef}
          value={content}
          onChange={(e) => onChange(e.target.value)}
          onFocus={() => setIsFocused(true)}
          onBlur={() => setIsFocused(false)}
          placeholder={placeholder}
          className={styles.textarea}
        />
      </div>
      
      {/* 변수 목록 */}
      {variables.length > 0 && (
        <div className={styles.variablesList}>
          <div className={styles.variablesTitle}>사용된 변수:</div>
          <div className={styles.variablesGrid}>
            {variables.map((variable, index) => (
              <span key={index} className={styles.variableTag}>
                {`{{${variable}}}`}
              </span>
            ))}
          </div>
        </div>
      )}

      {/* 미리보기 */}
      <div className={styles.preview}>
        <div className={styles.previewContent}>
          {(() => {
            // === 🌟 [수정됨] 미리보기 렌더링 로직 개선 ===

            // 1. 기본 서식 및 변수 처리
            let processedContent = content || '';
            
            // 먼저 변수를 HTML로 변환
            // 서명 변수는 특별한 스타일 적용
    processedContent = processedContent.replace(/\{\{(signature|worker_signature|company_signature)\}\}/g, '<span class="signature-variable">$1</span>');
    
    // 일반 변수 처리
    processedContent = processedContent.replace(/\{\{([^}]+)\}\}/g, '<span class="variable">$1</span>');
            
            // HTML 블록 요소들을 보호 (테이블, div 등)
            const blockElements = ['table', 'div', 'hr', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6'];
            const protectedBlocks: string[] = [];
            
            blockElements.forEach(tag => {
                const regex = new RegExp(`<${tag}[^>]*>[\\s\\S]*?<\\/${tag}>`, 'g');
                processedContent = processedContent.replace(regex, (match) => {
                    protectedBlocks.push(match);
                    return `__PROTECTED_BLOCK_${protectedBlocks.length - 1}__`;
                });
            });
            
            // 보호된 블록 외부에서만 서식 처리
            processedContent = processedContent.replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>');
            processedContent = processedContent.replace(/\*(.*?)\*/g, '<em>$1</em>');
            processedContent = processedContent.replace(/`(.*?)`/g, '<code>$1</code>');
            processedContent = processedContent.replace(/<center>(.*?)<\/center>/g, '<div style="text-align: center;">$1</div>');
            processedContent = processedContent.replace(/^---$/gm, '<hr style="border: 1px solid #ccc; margin: 10px 0;">');
            
            // === 🌟 [테이블만 특별 처리] 다른 텍스트는 정상 유지 ===
            // 1. 연속된 빈 줄을 최대 2개로 제한 (일반 텍스트는 유지)
            processedContent = processedContent.replace(/\n{3,}/g, '\n\n');
            
            // 2. 테이블 앞뒤의 불필요한 줄바꿈만 제거
            processedContent = processedContent.replace(/\n+(<table[^>]*>)/g, '$1');
            processedContent = processedContent.replace(/(<\/table>)\n+/g, '$1');
            
            // 3. 일반 텍스트는 줄바꿈을 <br>로 변환
            processedContent = processedContent.replace(/\n/g, '<br>');
            
            // 4. 테이블 내부의 <br> 태그만 제거 (테이블 구조 보호)
            processedContent = processedContent.replace(/(<table[^>]*>)(<br>)*(<thead|<tbody|<tr|<th|<td)/g, '$1$3');
            processedContent = processedContent.replace(/(<\/thead>|<\/tbody>|<\/tr>|<\/th>|<\/td>)(<br>)*(<thead|<tbody|<tr|<th|<td|<\/table>)/g, '$1$3');
            
            // 5. 연속된 <br> 태그를 최대 2개로 제한 (일반 텍스트는 유지)
            processedContent = processedContent.replace(/(<br>){3,}/g, '<br><br>');
            
            // 보호된 블록들을 복원
            protectedBlocks.forEach((block, index) => {
                processedContent = processedContent.replace(`__PROTECTED_BLOCK_${index}__`, block);
            });
            
            return <div dangerouslySetInnerHTML={{ __html: processedContent }} />;
          })()}
        </div>
      </div>
    </div>
  );
}
