const fs = require('fs');
const path = require('path');

// Supabase 클라이언트 설정
const { createClient } = require('@supabase/supabase-js');

// 환경 변수에서 Supabase 설정 가져오기
const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!supabaseUrl || !supabaseKey) {
  console.error('Supabase 환경 변수가 설정되지 않았습니다.');
  process.exit(1);
}

const supabase = createClient(supabaseUrl, supabaseKey);

async function uploadTemplates() {
  try {
    const publicPath = path.join(__dirname, '..', 'public');
    
    // 등록할 템플릿 파일들
    const templateFiles = [
      {
        name: '근로계약서',
        fileName: '근로계약서.docx',
        description: '표준 근로계약서 템플릿'
      },
      {
        name: '입사시 작성서류',
        fileName: '입사시 작성서류(근로계약서 외).docx',
        description: '입사시 작성서류 템플릿 (근로계약서 외)'
      }
    ];

    for (const template of templateFiles) {
      const filePath = path.join(publicPath, template.fileName);
      
      // 파일이 존재하는지 확인
      if (!fs.existsSync(filePath)) {
        console.warn(`파일을 찾을 수 없습니다: ${template.fileName}`);
        continue;
      }

      // 파일을 base64로 인코딩
      const fileBuffer = fs.readFileSync(filePath);
      const fileData = fileBuffer.toString('base64');

      // 기존 템플릿이 있는지 확인
      const { data: existingTemplate } = await supabase
        .from('contract_templates')
        .select('id')
        .eq('name', template.name)
        .single();

      if (existingTemplate) {
        // 기존 템플릿 업데이트
        const { data, error } = await supabase
          .from('contract_templates')
          .update({
            file_data: fileData,
            file_name: template.fileName,
            description: template.description,
            updated_at: new Date().toISOString()
          })
          .eq('id', existingTemplate.id)
          .select()
          .single();

        if (error) {
          console.error(`템플릿 업데이트 오류 (${template.name}):`, error);
        } else {
          console.log(`✅ 템플릿 업데이트 완료: ${template.name}`);
        }
      } else {
        // 새 템플릿 생성
        const { data, error } = await supabase
          .from('contract_templates')
          .insert({
            name: template.name,
            description: template.description,
            file_data: fileData,
            file_type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
            file_name: template.fileName,
            created_at: new Date().toISOString()
          })
          .select()
          .single();

        if (error) {
          console.error(`템플릿 생성 오류 (${template.name}):`, error);
        } else {
          console.log(`✅ 템플릿 생성 완료: ${template.name}`);
        }
      }
    }

    console.log('🎉 모든 템플릿 업로드가 완료되었습니다!');
  } catch (error) {
    console.error('템플릿 업로드 오류:', error);
  }
}

uploadTemplates();
